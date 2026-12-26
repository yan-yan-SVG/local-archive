/**
 * 主进程入口：窗口管理、全局快捷键、托盘、IPC 注册、生命周期。
 */
import { app, BrowserWindow, dialog, globalShortcut, ipcMain, Menu, nativeImage, nativeTheme, Notification, screen, shell, Tray, clipboard } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AppSettings,
  BatchAction,
  FilterQuery,
  ID,
  ImportPreview,
  NewResource,
  QuickAddKind,
  Resource,
} from '../shared/types';
import { IPC } from '../shared/ipc-channels';
import { PROVIDER_PRESETS } from '../shared/providers';
import { JsonStore } from './store';
import { Repository } from './repository';
import { emptyDatabase } from './defaults';
import { fetchMeta, normalizeUrl } from './metadata';
import { buildPreview, importRows, parseImportFile } from './importer';
import {
  createBackup,
  createBackupSync,
  exportDatabase,
  exportResources,
  listBackups,
  readBackup,
  readTextFile,
} from './backup';
import { expiryBadge, getSystemAccentColor, supportsMica } from './platform';
import { collectPending, dayKey, nextCheckAt, pruneRecord } from './notify';
import { BRAND } from '../shared/brand';
import { migrateLegacyUserData } from './user-data-migration';

// 主进程由 esbuild 打包为 CommonJS，import.meta.url 在 CJS 中为 undefined，
// 因此这里基于 __dirname 推导资源目录，而不是 fileURLToPath(import.meta.url)
declare const __dirname: string;

const isDev = !app.isPackaged;
const DEV_SERVER = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5273';

app.setName(BRAND.name);

/**
 * Windows 通知的身份标识。必须与 electron-builder 的 appId 一致：
 * 通知中心是按 AppUserModelId 把通知归到某个开始菜单快捷方式下的，
 * 两者对不上时通知会被系统直接丢弃（或显示成 electron.app.Electron）。
 */
app.setAppUserModelId(BRAND.appId);

// 品牌改名会改变默认 userData 目录；先把旧版的业务数据复制到新目录。
const explicitUserDataPath =
  process.argv.includes('--user-data-dir') || process.argv.some((arg) => arg.startsWith('--user-data-dir='));
const userDataMigration = migrateLegacyUserData({
  appDataPath: app.getPath('appData'),
  targetPath: app.getPath('userData'),
  legacyNames: BRAND.legacyUserDataNames,
  explicitUserDataPath,
});
if (userDataMigration.migratedFrom) {
  console.log(`[migration] 已从旧目录迁移数据：${userDataMigration.migratedFrom}`);
}
if (userDataMigration.error) {
  console.warn(`[migration] 旧数据目录迁移失败：${userDataMigration.error}`);
}

/**
 * 崩溃健康度记录。放在独立文件里，不写进用户数据文件 ——
 * 后者会被导出、备份、导入，混入运行时状态会污染数据契约。
 */
const healthStore = new JsonStore<{ gpuFailures: number; rendererReloads: number }>(
  'health.json',
  { gpuFailures: 0, rendererReloads: 0 },
);
let health = healthStore.readSync();

// GPU 连续异常两次后，下次启动直接走软件渲染。
// 这条分支必须发生在 app ready 之前，否则不会生效。
if (health.gpuFailures >= 2) {
  app.disableHardwareAcceleration();
  console.warn(`[gpu] 已连续 ${health.gpuFailures} 次异常，本次启动禁用硬件加速`);
}

/** 系统通知的去重记录（同一天内同一项只提醒一次）与最近一次检查日期 */
const notifyStore = new JsonStore<{ sent: Record<string, number>; lastCheck: string }>(
  'notify-state.json',
  { sent: {}, lastCheck: '' },
);
let notifyState = notifyStore.readSync();

// ---------- 数据层 ----------
const store = new JsonStore<ReturnType<typeof emptyDatabase>>('vault-data.json', emptyDatabase());
let db = store.readSync();
let repository = new Repository(db, persist, {
  onChanged: broadcastDataChanged,
  getStorageBytes: () => {
    try {
      return fs.existsSync(store.path) ? fs.statSync(store.path).size : 0;
    } catch {
      return 0;
    }
  },
});

function persist(target: typeof db, immediate = false): void {
  db = target;
  if (immediate) void store.writeNow(target);
  else store.scheduleWrite(target);
}

// 首次启动（或数据文件损坏重建后）立即落盘一份，
// 保证「数据目录存在时数据文件必然存在」，用户与备份流程都有确定基线
if (!store.exists()) {
  void store.writeNow(repository.exportAll());
}

// ---------- 窗口 ----------
let mainWindow: BrowserWindow | null = null;
let quickWindow: BrowserWindow | null = null;
let settingsWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let quitCleanupDone = false;
/** 本次运行内渲染进程恢复次数（防止崩溃循环里反复重启） */
let rendererRecoveries = 0;

function rendererUrl(page: string): string {
  return isDev ? `${DEV_SERVER}/${page}.html` : `file://${path.join(__dirname, '../renderer', page)}.html`;
}

/** 统一窗口图标。开发态读仓库资源，打包态读 extraResources；找不到时回退 exe 自带图标。 */
function windowIcon(): Electron.NativeImage | undefined {
  const candidates = [
    path.join(__dirname, '../../build/icon.ico'),
    path.join(process.resourcesPath, 'build', 'icon.ico'),
    path.join(__dirname, '../../build/icon.png'),
    path.join(process.resourcesPath, 'build', 'icon.png'),
  ];
  const hit = candidates.find((p) => fs.existsSync(p));
  if (hit) {
    const image = nativeImage.createFromPath(hit);
    if (!image.isEmpty()) return image;
  }
  try {
    const exe = nativeImage.createFromPath(process.execPath);
    return exe.isEmpty() ? undefined : exe;
  } catch {
    return undefined;
  }
}

function resolveTheme(theme: AppSettings['theme']): 'light' | 'dark' {
  if (theme === 'system') {
    return nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
  }
  return theme;
}

/** 云母材质是否生效（设置打开 + 系统支持，两者缺一不可） */
function micaEnabled(): boolean {
  return repository.getSettings().windowMaterial === 'mica' && supportsMica();
}

/**
 * 窗口底色。必须与 app.css 的 --bg 精确一致：
 * 浏览器窗口是圆角的，底色对不上时圆角四角会露出这条色差（Windows 上尤其明显）。
 * 改app.css 里的 --bg 时记得回来同步这里。
 *
 * 例外：开启云母材质时底色必须交还给系统（全透明），
 * 否则不透明底色会把 DWM 绘制的材质整块盖住，设置项看起来「没生效」。
 */
function windowBackground(theme: AppSettings['theme']): string {
  if (micaEnabled()) return '#00000000';
  if (resolveTheme(theme) === 'dark') {
    // 与 app.css 的 :root[data-oled][data-theme='dark'] 保持一致
    return repository.getSettings().oledBlack ? '#000000' : '#111315';
  }
  return '#efede6';
}

/**
 * 标题栏覆盖层（Window Controls Overlay）配色。
 *
 * 用系统绘制的窗口按钮，而不是自绘按钮 —— 换来的是 Windows 11 的
 * Snap Layouts（悬停最大化按钮弹出吸附布局）与原生贴边行为，
 * 自绘按钮无论如何都拿不到这两样。代价是主题切换时要主动同步配色。
 */
function titleBarOverlayOptions(theme: AppSettings['theme']) {
  const dark = resolveTheme(theme) === 'dark';
  return {
    color: dark ? '#191c20' : '#faf8f3', // = --bg-panel
    symbolColor: dark ? '#c8c3b9' : '#50555f', // = --text-soft
    height: 42, // = --titlebar-h
  };
}

/**
 * 校验记忆的窗口位置是否仍落在某块屏幕内。
 * 拔掉外接显示器后保存的坐标会指向不存在的屏幕，
 * 窗口在屏幕外打开且拖不回来 —— 表现为「应用启动了但看不见」。
 */
function safeWindowBounds(b: AppSettings['windowBounds']): {
  x?: number;
  y?: number;
  width: number;
  height: number;
} {
  const width = Math.min(Math.max(b?.width || 1280, 940), 8000);
  const height = Math.min(Math.max(b?.height || 820, 600), 8000);
  if (b?.x == null || b?.y == null) return { width, height };
  const visible = screen.getAllDisplays().some((d) => {
    const a = d.workArea;
    // 标题栏至少要有可抓取的一块落在工作区内
    return b.x! + 160 > a.x && b.x! < a.x + a.width - 40 && b.y! + 40 > a.y && b.y! < a.y + a.height - 20;
  });
  return visible ? { x: b.x, y: b.y, width, height } : { width, height };
}

function createMainWindow(): void {
  const settings = repository.getSettings();
  mainWindow = new BrowserWindow({
    ...safeWindowBounds(settings.windowBounds),
    minWidth: 940,
    minHeight: 600,
    show: false,
    backgroundColor: windowBackground(settings.theme),
    title: `${BRAND.name} ${BRAND.latin}`,
    icon: windowIcon(),
    autoHideMenuBar: true,
    // Windows 11原生圆角。Electron 35+ 支持这个选项；
    // 不开的话 frameless 窗口是直角，和界面里8px圆角对不上，很割裂。
    roundedCorners: true,
    // 隐藏系统标题栏，同时把原生窗口按钮保留回来（自绘标题栏见 App.tsx）。
    // 这里曾漏掉这一步：系统标题栏与自绘标题栏同时出现，白白吃掉 39px 高度。
    titleBarStyle: 'hidden',
    titleBarOverlay: titleBarOverlayOptions(settings.theme),
    ...(micaEnabled() ? { backgroundMaterial: 'mica' as const } : {}),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  });

  if (isDev) {
    mainWindow.loadURL(rendererUrl('index'));
  } else {
    mainWindow.loadURL(rendererUrl('index'));
  }

  mainWindow.once('ready-to-show', () => {
    // --hidden 由「开机自启」写入：静默驻留托盘，不弹窗打扰
    if (!repository.getSettings().startMinimized && !process.argv.includes('--hidden')) {
      mainWindow?.show();
      mainWindow?.focus();
    }
    refreshTaskbarBadge();
  });

  const saveBounds = () => {
    if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isMinimized()) return;
    const b = mainWindow.getBounds();
    repository.setSettings({ windowBounds: { x: b.x, y: b.y, width: b.width, height: b.height } });
  };
  mainWindow.on('resized', saveBounds);
  mainWindow.on('moved', saveBounds);

  mainWindow.on('close', (e) => {
    if (!isQuitting && repository.getSettings().closeToTray) {
      e.preventDefault();
      // 关闭到托盘时进程并不退出，这里主动落盘，保证数据不依赖退出时机
      void store.writeNow(repository.exportAll());
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // 渲染进程崩溃后自动重建页面：对凭证库来说，留一个白屏比闪一下糟糕得多。
  // 用计数兜底，避免「一加载就崩」时反复重启刷屏。
  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    console.error('[renderer] 渲染进程异常退出：', details.reason, details.exitCode);
    if (rendererRecoveries >= 3) {
      toast('界面进程多次异常退出，请手动重启应用', 'error');
      return;
    }
    rendererRecoveries += 1;
    health = { ...health, rendererReloads: health.rendererReloads + 1 };
    void healthStore.writeNow(health);
    setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.reload();
    }, 600);
  });

  // 外部链接用系统浏览器打开
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
}

function createQuickWindow(): BrowserWindow {
  const area = screen.getPrimaryDisplay().workArea;
  const width = Math.min(680, Math.max(520, area.width - 32));
  const height = Math.min(640, Math.max(440, area.height - 32));
  const win = new BrowserWindow({
    width,
    height,
    x: Math.round(area.x + (area.width - width) / 2),
    y: Math.round(area.y + (area.height - height) / 2),
    show: false,
    frame: false,
    resizable: true,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    fullscreenable: false,
    backgroundColor: resolveTheme(repository.getSettings().theme) === 'dark' ? '#191c20' : '#faf8f3', // = --bg-panel，见 windowBackground() 注释
    icon: windowIcon(),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  win.loadURL(rendererUrl('quick'));
  win.on('blur', () => {
    // 失焦自动隐藏，保持"弹出即用"的轻量感
    if (!win.webContents.isDevToolsOpened()) win.hide();
  });
  win.on('hide', () => {
    // 快速录入后窗口随时可能被隐藏，主动落盘避免数据滞留内存
    void store.writeNow(repository.exportAll());
  });
  win.on('closed', () => {
    quickWindow = null;
  });
  return win;
}

function showQuickAdd(kind?: QuickAddKind): void {
  if (!quickWindow || quickWindow.isDestroyed()) {
    quickWindow = createQuickWindow();
  }
  const win = quickWindow;
  if (!win.isVisible()) win.center();
  win.setAlwaysOnTop(true, 'screen-saver');
  win.show();
  win.focus();
  const notify = () => win.webContents.send(IPC.EVT_QUICK_ADD, kind);
  if (win.webContents.isLoadingMainFrame()) {
    win.webContents.once('did-finish-load', notify);
  } else {
    notify();
  }
}

function createSettingsWindow(): void {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.focus();
    return;
  }
  settingsWindow = new BrowserWindow({
    width: 820,
    height: 680,
    show: false,
    parent: mainWindow ?? undefined,
    backgroundColor: windowBackground(repository.getSettings().theme),
    title: `设置 - ${BRAND.name}`,
    icon: windowIcon(),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  settingsWindow.loadURL(rendererUrl('settings'));
  settingsWindow.once('ready-to-show', () => settingsWindow?.show());
  settingsWindow.on('closed', () => {
    settingsWindow = null;
  });
}

// ---------- 广播 ----------
function broadcastDataChanged(): void {
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send(IPC.EVT_DATA_CHANGED);
  }
    // 数据变化可能带来到期项增减，角标跟着更新
    refreshTaskbarBadge();
}

function toast(msg: string, kind: 'info' | 'error' | 'success' = 'info'): void {
  const target = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
  target?.webContents.send(IPC.EVT_TOAST, msg, kind);
}

  /** 统一的主窗口唤起：托盘、通知单击、第二实例都走这里 */
  function showMainWindow(): void {
    if (!mainWindow || mainWindow.isDestroyed()) {
      createMainWindow();
      return;
    }
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }

  // ---------- Windows 桌面集成 ----------

  /**
   * 任务栏角标：有已过期 / 7 天内到期的订阅时，在任务栏图标上叠一个红点。
   * 顶栏的呼吸红点只在窗口可见时起作用，角标是窗口被遮挡或最小化时唯一的提示。
   */
  function refreshTaskbarBadge(): void {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    try {
      const d = repository.dashboard();
      const urgent = d.expired.length + d.critical.length;
      if (!urgent) {
        mainWindow.setOverlayIcon(null, '');
        return;
      }
      mainWindow.setOverlayIcon(expiryBadge(), `${urgent} 项订阅需要处理`);
    } catch (e) {
      console.warn('[badge] 更新任务栏角标失败', e);
    }
  }

  /**
   * 跳转列表：右键任务栏图标时的快捷入口。
   * 未通过安装包安装（开发态 / 便携版）时可能失败，属预期情况，忽略即可。
   */
  function buildJumpList(): void {
    if (process.platform !== 'win32') return;
    try {
      app.setJumpList([
        {
          type: 'tasks',
          items: [
            {
              type: 'task',
              program: process.execPath,
              args: '--quick-add',
              title: '快速添加',
              description: '打开快速添加窗口（链接 / 文件 / 笔记）',
              iconPath: process.execPath,
              iconIndex: 0,
            },
            {
              type: 'task',
              program: process.execPath,
              args: '--settings',
              title: '设置',
              description: '打开设置窗口',
              iconPath: process.execPath,
              iconIndex: 0,
            },
          ],
        },
      ]);
    } catch (e) {
      console.warn('[jumplist] 构建跳转列表失败', e);
    }
  }

  /** 把「开机自启」设置同步给系统（Windows 下由 Electron 写注册表 Run 项） */
  function applyLoginItem(): void {
    if (process.platform !== 'win32') return;
    try {
      app.setLoginItemSettings({
        openAtLogin: repository.getSettings().launchAtLogin,
        // 自启时静默驻留托盘：与 startMinimized 不同，这是「系统替我启动」的场景，
        // 用户并没有坐在电脑前等着看窗口。
        args: ['--hidden'],
      });
    } catch (e) {
      console.warn('[autostart] 设置开机自启失败', e);
    }
  }

  // ---------- 到期提醒 → 系统通知 ----------
  let notifyTimer: NodeJS.Timeout | null = null;

  /** 看板把到期项分成三组，通知关心的是它们的并集 */
  function dueAlerts() {
    const d = repository.dashboard();
    return [...d.expired, ...d.critical, ...d.warning];
  }

  /**
   * 检查并发送到期提醒。
   * 一天最多发一条：内容是全量合并的，而不是每项一条 ——
   * 通知中心被同一个应用刷屏是用户关掉通知的头号原因。
   */
  function runNotifyCheck(force = false): { ok: boolean; message: string } {
    if (!Notification.isSupported()) {
      return { ok: false, message: '当前系统不支持应用通知' };
    }
    if (!force && !repository.getSettings().notifyExpiry) {
      return { ok: false, message: '到期提醒已在设置中关闭' };
    }

    const now = Date.now();
    const pending = collectPending(dueAlerts(), notifyState.sent, now);

    // 无论有没有内容要发，都记下「今天查过了」，避免启动时重复补查
    const sent = { ...notifyState.sent };
    if (pending) for (const k of pending.keys) sent[k] = now;
    notifyState = { sent: pruneRecord(sent, now), lastCheck: dayKey(now) };
    void notifyStore.writeNow(notifyState);

    if (!pending) return { ok: false, message: '当前没有需要提醒的到期项' };

    const n = new Notification({ title: pending.title, body: pending.body });
    n.on('click', () => {
      showMainWindow();
      mainWindow?.webContents.send(IPC.EVT_FOCUS_ALERTS);
    });
    n.show();
    return { ok: true, message: `已提醒：${pending.title}` };
  }

  /** 排下一次检查（每次执行后重新排，避免长时间 setTimeout 漂移） */
  function scheduleNotify(): void {
    if (notifyTimer) {
      clearTimeout(notifyTimer);
      notifyTimer = null;
    }
    if (!Notification.isSupported() || !repository.getSettings().notifyExpiry) return;
    const at = nextCheckAt(Date.now(), repository.getSettings().notifyHour);
    notifyTimer = setTimeout(() => {
      runNotifyCheck();
      scheduleNotify();
    }, Math.max(1000, at - Date.now()));
  }

  /**
   * 启动时补一次检查：应用常常是「装机后一直没开」，
   * 只在整点触发的话，用户可能永远收不到提醒。
   */
  function catchUpNotify(): void {
    const s = repository.getSettings();
    if (!s.notifyExpiry || !Notification.isSupported()) return;
    const now = Date.now();
    const todayAt = new Date(now);
    todayAt.setHours(s.notifyHour, 0, 0, 0);
    if (notifyState.lastCheck !== dayKey(now) && now >= todayAt.getTime()) {
      runNotifyCheck();
    }
  }

  /** 命令行参数：跳转列表 / 开机自启会带参启动 */
  function handleStartupArgs(): void {
    if (process.argv.includes('--quick-add')) {
      setTimeout(() => showQuickAdd(), 350);
    } else if (process.argv.includes('--settings')) {
      setTimeout(() => createSettingsWindow(), 450);
    }
  }

// ---------- 全局快捷键 ----------
function registerShortcuts(): void {
  globalShortcut.unregisterAll();
  const s = repository.getSettings();
  try {
    if (s.quickAddShortcut) {
      const ok = globalShortcut.register(s.quickAddShortcut, showQuickAdd);
      if (!ok) console.warn(`[shortcut] 快速录入快捷键注册失败：${s.quickAddShortcut}`);
    }
    if (s.toggleWindowShortcut) {
      const ok = globalShortcut.register(s.toggleWindowShortcut, () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          if (mainWindow.isVisible() && mainWindow.isFocused()) mainWindow.hide();
          else {
            mainWindow.show();
            mainWindow.focus();
          }
        } else {
          createMainWindow();
        }
      });
      if (!ok) console.warn(`[shortcut] 主窗口快捷键注册失败：${s.toggleWindowShortcut}`);
    }
  } catch (e) {
    console.warn('[shortcut] 注册异常', e);
  }
}

// ---------- 托盘 ----------
function buildTray(): void {
  // 开发态：build/ 下直接引用；打包态：随包放在 resources/build/
  const dirs = isDev
    ? [path.join(__dirname, '../../build')]
    : [path.join(process.resourcesPath, 'build'), path.join(__dirname, '../../build')];

  // ICO 在 Electron/Windows 的不同缩放比例下可能只取到某一档，导致托盘图标发虚。
  // 这里显式把 16/20/24/32/40/48/64 像素图作为同一 NativeImage 的多倍率表示，
  // 让系统按当前 DPI 选择真正重绘过的资源，而不是放大 16px 单图。
  let image = nativeImage.createEmpty();
  const traySizes = [16, 20, 24, 32, 40, 48, 64];
  for (const dir of dirs) {
    let added = 0;
    for (const size of traySizes) {
      const file = path.join(dir, `tray-${size}.png`);
      if (!fs.existsSync(file)) continue;
      image.addRepresentation({ scaleFactor: size / 16, buffer: fs.readFileSync(file) });
      added++;
    }
    if (added > 0) break;
  }

  // 兼容升级前只打包了 tray.ico / tray.png 的旧安装目录。
  if (image.isEmpty()) {
    const fallback = dirs
      .flatMap((dir) => [path.join(dir, 'tray.ico'), path.join(dir, 'tray@2x.png'), path.join(dir, 'tray.png')])
      .find((p) => fs.existsSync(p));
    if (fallback) image = nativeImage.createFromPath(fallback);
  }
  if (image.isEmpty()) {
    // 兜底：与 build/tray-*.png 同源的「坐标缎带」透明版，避免托盘空白或回退到旧品牌。
    const buf = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="32" height="32"><path d="M64 82c0-14 11-25 25-25h52c22 0 35 25 22 43l-45 63c-9 12-2 29 14 29h38c14 0 25 11 25 25" transform="translate(-2 -8)" fill="none" stroke="#060b11" stroke-width="42" stroke-linecap="round"/><path d="M64 82c0-14 11-25 25-25h52c22 0 35 25 22 43l-45 63c-9 12-2 29 14 29h38c14 0 25 11 25 25" transform="translate(-2 -8)" fill="none" stroke="#f6eddf" stroke-width="30" stroke-linecap="round"/><rect x="84" y="54" width="20" height="147" rx="10" transform="translate(-2 -8)" fill="#4c67e8"/><circle cx="177" cy="95" r="9" transform="translate(-2 -8)" fill="#f3d8a5" stroke="#0a1017" stroke-opacity="0.28" stroke-width="2"/></svg>`,
    );
    image = nativeImage.createFromDataURL(
      `data:image/svg+xml;base64,${buf.toString('base64')}`,
    );
  }
  tray = new Tray(image);
  tray.setToolTip(`${BRAND.name} ${BRAND.latin}`);
  refreshTrayMenu();
  tray.on('click', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.isVisible() ? mainWindow.hide() : mainWindow.show();
    }
  });
}

function refreshTrayMenu(): void {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    { label: '显示主窗口', click: () => { if (mainWindow) { mainWindow.show(); mainWindow.focus(); } } },
    { label: '快速添加…', click: () => showQuickAdd() },
    { type: 'separator' },
    { label: '设置…', click: createSettingsWindow },
    {
      label: '立即备份',
      click: async () => {
        try {
          const p = await createBackup(repository.exportAll(), repository.getSettings().backupKeep);
          toast(`已备份到 ${p}`, 'success');
        } catch (e) {
          toast(`备份失败：${(e as Error).message}`, 'error');
        }
      },
    },
    { type: 'separator' },
    {
      label: '退出',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

// ---------- 导入 ----------
async function pickImportFile(): Promise<{ path: string; format: 'csv' | 'json' } | null> {
  const res = await dialog.showOpenDialog({
    title: '选择要导入的文件',
    properties: ['openFile'],
    filters: [
      { name: 'CSV 文件', extensions: ['csv'] },
      { name: 'JSON 文件', extensions: ['json'] },
      { name: '全部文件', extensions: ['*'] },
    ],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  const p = res.filePaths[0];
  return { path: p, format: p.toLowerCase().endsWith('.json') ? 'json' : 'csv' };
}

async function pickLocalFile(): Promise<string | null> {
  const owner = BrowserWindow.getFocusedWindow() ?? mainWindow;
  const options: Electron.OpenDialogOptions = {
    title: '选择本地文件',
    properties: ['openFile'],
  };
  const res =
    owner && !owner.isDestroyed()
      ? await dialog.showOpenDialog(owner, options)
      : await dialog.showOpenDialog(options);
  return res.canceled ? null : res.filePaths[0] ?? null;
}

// ---------- IPC ----------
function registerIpc(): void {
  ipcMain.handle(IPC.RESOURCE_LIST, (_e, query: FilterQuery) => repository.list(query || {}));
  ipcMain.handle(IPC.RESOURCE_GET, (_e, id: ID) => repository.get(id));
  ipcMain.handle(IPC.RESOURCE_CREATE, (_e, data: NewResource) => repository.create(data));

  ipcMain.handle(IPC.RESOURCE_UPDATE, (_e, id: ID, patch: Partial<Resource>) =>
    repository.update(id, patch || {}),
  );
  ipcMain.handle(IPC.RESOURCE_DELETE, (_e, ids: ID[]) => {
    const n = repository.remove(Array.isArray(ids) ? ids : [ids]);
    return { ok: true, affected: n };
  });
  ipcMain.handle(IPC.RESOURCE_BATCH, (_e, ids: ID[], action: BatchAction) => {
    const n = repository.batch(Array.isArray(ids) ? ids : [ids], action);
    return { ok: true, affected: n };
  });
  ipcMain.handle(IPC.RESOURCE_STATS, () => repository.stats());
  ipcMain.handle(IPC.RESOURCE_EXPORT_SELECTED, async (_e, ids: ID[]) => {
    const map = new Map(repository.all().map((r) => [r.id, r]));
    const list = (ids || []).map((id) => map.get(id)).filter(Boolean) as Resource[];
    if (!list.length) return { ok: false, canceled: true };
    const out = await exportResources(list, 'csv');
    return out ? { ok: true, path: out } : { ok: false, canceled: true };
  });

  ipcMain.handle(IPC.META_FETCH, async (_e, url: string) => {
    return fetchMeta(url, repository.getSettings().fetchTimeout);
  });

  // ---------- 凭证与订阅 ----------

  ipcMain.handle(IPC.SECRET_PRESETS, () => PROVIDER_PRESETS);

  ipcMain.handle(IPC.SECRET_REVEAL, (_e, id: ID) => repository.revealSecret(id));

  ipcMain.handle(IPC.SECRET_UPDATE, (_e, id: ID, patch) => repository.updateSecret(id, patch));

  ipcMain.handle(IPC.SECRET_DASHBOARD, () => repository.dashboard());

  ipcMain.handle(IPC.CLIPBOARD_CLEAR, () => {
    clipboard.clear();
  });

  ipcMain.handle(
    IPC.CLIPBOARD_WRITE,
    (_e, text: string, sensitive?: boolean) => {
      clipboard.writeText(text);
      const settings = repository.getSettings();
      const secs = sensitive ? settings.clipboardClearSeconds : 0;
      if (secs > 0) {
        // 仅当剪贴板内容未被用户替换时才清空，避免误删用户新复制的内容。
        // 注意：Electron 38+ 起 clipboard.readText() 返回 Promise<string>（异步），
        // 旧版是同步 string。这里 await 后再比对，行为与旧版一致。
        setTimeout(async () => {
          const current = await clipboard.readText();
          if (current === text) {
            clipboard.clear();
            for (const w of BrowserWindow.getAllWindows()) {
              if (!w.isDestroyed()) w.webContents.send(IPC.EVT_CLIPBOARD_CLEARED);
            }
          }
        }, secs * 1000);
        return { ok: true, clearIn: secs };
      }
      return { ok: true, clearIn: 0 };
    },
  );

  ipcMain.handle(IPC.CATEGORY_RENAME, (_e, from: string, to: string) => ({
    ok: true,
    affected: repository.renameCategory(from, to),
  }));
  ipcMain.handle(IPC.CATEGORY_DELETE, (_e, name: string) => ({
    ok: true,
    affected: repository.deleteCategory(name),
  }));
  ipcMain.handle(IPC.TAG_RENAME, (_e, from: string, to: string) => ({
    ok: true,
    affected: repository.renameTag(from, to),
  }));
  ipcMain.handle(IPC.TAG_DELETE, (_e, name: string) => ({
    ok: true,
    affected: repository.deleteTag(name),
  }));

  ipcMain.handle(IPC.FILTER_LIST, () => repository.listFilters());
  ipcMain.handle(IPC.FILTER_SAVE, (_e, name: string, query: FilterQuery) =>
    repository.saveFilter(name, query || {}),
  );
  ipcMain.handle(IPC.FILTER_DELETE, (_e, id: ID) => ({
    ok: repository.deleteFilter(id),
    affected: 1,
  }));

  ipcMain.handle(IPC.SETTINGS_GET, () => repository.getSettings());
  ipcMain.handle(IPC.SETTINGS_SET, (_e, patch: Partial<AppSettings>) => {
    const next = repository.setSettings(patch || {});
    registerShortcuts();
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w.isDestroyed()) w.webContents.send(IPC.EVT_THEME_CHANGED, next.theme);
    }
    // 下面几项不只是「存一个值」：主进程要跟着对系统做动作
    if (patch && 'launchAtLogin' in patch) applyLoginItem();
    if (patch && ('notifyExpiry' in patch || 'notifyHour' in patch)) scheduleNotify();
    if (patch && 'windowMaterial' in patch) applyWindowMaterial();
    return next;
  });

  ipcMain.handle(IPC.GET_CAPABILITIES, () => ({
    platform: process.platform,
    mica: supportsMica(),
    notifications: Notification.isSupported(),
    launchAtLogin: process.platform === 'win32',
    accentColor: getSystemAccentColor(),
  }));
  ipcMain.handle(IPC.TEST_NOTIFICATION, () => runNotifyCheck(true));

  ipcMain.handle(IPC.IMPORT_PICK_AND_PREVIEW, async () => {
    const picked = await pickImportFile();
    if (!picked) return null;
    const content = await readTextFile(picked.path);
    const preview = buildPreview(content, picked.format);
    preview.__file = picked.path;
    return preview;
  });
  ipcMain.handle(IPC.PICK_LOCAL_FILE, () => pickLocalFile());

  ipcMain.handle(IPC.IMPORT_COMMIT, async (_e, preview: ImportPreview, dedupe: boolean) => {
    const filePath = preview?.__file;
    if (!filePath) {
      return {
        inserted: 0,
        updated: 0,
        skipped: 0,
        categoriesCreated: [],
        tagsCreated: [],
        errors: ['导入文件已失效，请重新选择'],
      };
    }
    const content = await readTextFile(filePath);
    const format = filePath.toLowerCase().endsWith('.json') ? 'json' : 'csv';
    const { rows, errors } = parseImportFile(content, format);
    return importRows(
      rows,
      {
        findByKey: (k) => repository.all().find((r) => r.url === k || r.filePath === k),
        create: (item) => {
          repository.create(item);
        },
        update: (id, patch) => {
          repository.update(id, patch);
        },
      },
      dedupe,
      errors,
    );
  });

  ipcMain.handle(IPC.EXPORT_ALL, async () => {
    const out = await exportDatabase(repository.exportAll(), `${BRAND.backupPrefix}-${new Date().toISOString().slice(0, 10)}.json`);
    return out ? { ok: true, path: out } : { ok: false, canceled: true };
  });

  ipcMain.handle(IPC.BACKUP_NOW, async () => {
    const p = await createBackup(repository.exportAll(), repository.getSettings().backupKeep);
    toast(`备份完成：${path.basename(p)}`, 'success');
    return { ok: true, path: p };
  });
  ipcMain.handle(IPC.BACKUP_LIST, () => listBackups());
  ipcMain.handle(IPC.BACKUP_RESTORE, async (_e, file: string) => {
    try {
      // 恢复前先给当前数据做一次安全备份
      await createBackup(repository.exportAll(), Math.max(repository.getSettings().backupKeep, 3));
      const data = await readBackup(file);
      repository.replaceAll(data);
      toast('数据已恢复', 'success');
      return { ok: true, message: `已从 ${path.basename(file)} 恢复 ${data.resources.length} 条记录` };
    } catch (err) {
      const msg = (err as Error).message;
      toast(`恢复失败：${msg}`, 'error');
      return { ok: false, message: msg };
    }
  });

  ipcMain.handle(IPC.OPEN_PATH, async (_e, p: string) => shell.openPath(p));
  ipcMain.handle(IPC.SHOW_ITEM, (_e, p: string) => {
    if (p && fs.existsSync(p)) shell.showItemInFolder(p);
  });
  ipcMain.handle(IPC.OPEN_EXTERNAL, async (_e, url: string) => {
    const u = normalizeUrl(url);
    if (!u) return;
    if (/^https?:/i.test(u)) await shell.openExternal(u);
    else await shell.openPath(u);
  });
  ipcMain.handle(IPC.DATA_STATS, () => {
    try {
      return fs.existsSync(store.path) ? fs.statSync(store.path).size : 0;
    } catch {
      return 0;
    }
  });
  ipcMain.handle(IPC.RELOAD, async () => {
    const fresh = store.readSync();
    repository.replaceAll(fresh);
  });

  ipcMain.handle(IPC.WIN_QUICK_ADD, (_e, kind?: QuickAddKind) => showQuickAdd(kind));
  ipcMain.handle(IPC.WIN_SETTINGS, () => createSettingsWindow());
  ipcMain.handle(IPC.WIN_MINIMIZE, () => BrowserWindow.getFocusedWindow()?.minimize());
  ipcMain.handle(IPC.WIN_MAXIMIZE, () => {
    const w = BrowserWindow.getFocusedWindow();
    if (!w) return false;
    if (w.isMaximized()) w.unmaximize();
    else w.maximize();
    return w.isMaximized();
  });
  ipcMain.handle(IPC.WIN_CLOSE, () => BrowserWindow.getFocusedWindow()?.close());
  ipcMain.handle(IPC.WIN_IS_MAXIMIZED, () => BrowserWindow.getFocusedWindow()?.isMaximized() ?? false);
  ipcMain.handle(IPC.WIN_SET_THEME, (_e, theme: AppSettings['theme']) => {
    const resolved = resolveTheme(theme);
    // 快速添加窗口铺满的是面板色，其余窗口铺的是底色 —— 两种都要对上，
    // 否则切换主题时圆角四角会闪出色差。
    const base = windowBackground(theme);
    const panel = resolved === 'dark' ? '#191c20' : '#faf8f3'; // = --bg-panel
    for (const w of BrowserWindow.getAllWindows()) {
      if (w.isDestroyed()) continue;
      w.setBackgroundColor(w === quickWindow ? panel : base);
      // 原生窗口按钮由系统绘制，不会跟着 CSS 变量走，必须主动同步配色
      if (w === mainWindow) {
        try {
          w.setTitleBarOverlay(titleBarOverlayOptions(theme));
        } catch (e) {
          console.warn('[titlebar] 同步标题栏覆盖层配色失败', e);
        }
      }
    }
  });
  ipcMain.handle(IPC.APP_QUIT, () => {
    isQuitting = true;
    app.quit();
  });

  /**
   * 运行时切换窗口背景材质。
   * 底色与材质必须一起改：只改材质会被不透明底色整块盖住，
   * 只改底色则会露出没有材质的透明窗口。
   */
  function applyWindowMaterial(): void {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.setBackgroundColor(windowBackground(repository.getSettings().theme));
    if (process.platform !== 'win32') return;
    try {
      mainWindow.setBackgroundMaterial(micaEnabled() ? 'mica' : 'none');
    } catch (e) {
      console.warn('[material] 切换窗口材质失败', e);
    }
  }

  // 方便调试：从渲染进程读取剪贴板
  ipcMain.handle('debug:clipboard', () => clipboard.readText());
}

// ---------- 生命周期 ----------
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });

  /**
   * GPU 进程异常统计。连续两次失败后，下次启动会禁用硬件加速
   * （见文件顶部），把「无 GPU / 驱动有问题的机器」从崩溃循环里捞出来。
   */
  let gpuFailedThisRun = false;
  app.on('child-process-gone', (_e, details) => {
    if (details.type !== 'GPU') return;
    gpuFailedThisRun = true;
    console.warn('[gpu] GPU 进程异常退出：', details.reason);
    health = { ...health, gpuFailures: health.gpuFailures + 1 };
    void healthStore.writeNow(health);
  });

  app.whenReady().then(async () => {
    // 清理过期备份
    try {
      const { pruneBackups } = await import('./backup');
      await pruneBackups(repository.getSettings().backupKeep);
    } catch {
      /* ignore */
    }

    // 启动完成后无条件落盘一次：
    // 保证迁移补全后的数据立即持久化，也让备份/恢复流程始终有确定基线
    void store.writeNow(repository.exportAll());

    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        {
          label: '文件',
          submenu: [
            { label: '快速添加…', accelerator: 'CmdOrCtrl+Shift+V', click: () => showQuickAdd() },
            { type: 'separator' },
            { label: '导出全部数据…', click: async () => { await exportDatabase(repository.exportAll(), 'vault.json'); } },
            { label: '立即备份', click: async () => { await createBackup(repository.exportAll(), repository.getSettings().backupKeep); } },
            { type: 'separator' },
            { label: '退出', role: 'quit' },
          ],
        },
        {
          label: '视图',
          submenu: [
            { label: '设置…', click: createSettingsWindow },
            { type: 'separator' },
            { role: 'reload' },
            { role: 'toggleDevTools' },
            { type: 'separator' },
            { role: 'resetZoom' },
            { role: 'zoomIn' },
            { role: 'zoomOut' },
            { role: 'togglefullscreen' },
          ],
        },
      ]),
    );

    registerIpc();
    buildTray();
    registerShortcuts();
    buildJumpList();
    applyLoginItem();
    createMainWindow();
    handleStartupArgs();
    scheduleNotify();
    // 延迟几秒再补发启动检查：避免开机自启时和系统启动项抢注意力
    setTimeout(() => catchUpNotify(), 6000);

    // 稳定运行两分钟即认为这次启动没有 GPU 问题，清掉历史计数。
    // 不做这一步的话，很久以前的两次偶发失败会让应用永久停在软件渲染上。
    setTimeout(() => {
      if (!gpuFailedThisRun && health.gpuFailures > 0) {
        health = { ...health, gpuFailures: 0 };
        void healthStore.writeNow(health);
      }
    }, 120000);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });
  });

  app.on('before-quit', () => {
    // 退出可能是托盘菜单、应用菜单或系统关机触发的；先统一标记退出，
    // 否则 closeToTray 的窗口 close 处理器会把系统退出误判成「隐藏到托盘」。
    isQuitting = true;
    if (quitCleanupDone) return;
    quitCleanupDone = true;

    const snapshot = repository.exportAll();
    const settings = repository.getSettings();
    try {
      // Electron 不会等待 async 事件处理器；退出备份必须同步完成，
      // 否则进程会在 Promise 落盘前结束并留下 0 字节文件。
      if (settings.autoBackup) {
        createBackupSync(snapshot, settings.backupKeep);
      }
    } catch (error) {
      console.warn('[backup] 退出前自动备份失败', error);
    } finally {
      store.flushSync(snapshot);
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && isQuitting) app.quit();
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    try {
      store.flushSync(repository.exportAll());
    } catch {
      /* ignore */
    }
  });
}
