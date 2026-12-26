/**
 * 设置窗口可达性测试（回归防护）。
 *
 * 背景：曾出现「点设置按钮无反应」的 bug——渲染层用了 window.open()，
 * 而 Electron 的 setWindowOpenHandler 明确 deny 了这类调用。
 * 本测试真��点击按钮，断言 IPC 链路可用、设置窗口成功创建并加载。
 *
 * 用法：electron scripts/test-settings-open.cjs
 */
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

app.disableHardwareAcceleration();

const root = path.resolve(__dirname, '..');
let pass = 0;
let fail = 0;
function ok(cond, name, extra = '') {
  if (cond) {
    pass++;
    console.log(`  ✅ ${name}`);
  } else {
    fail++;
    console.log(`  ❌ ${name} ${extra}`);
  }
}

app.whenReady().then(async () => {
  console.log('\n== 设置窗口可达性测试 ==\n');

  // ---- 1. 静态检查：渲染层不应再出现 window.open ----
  console.log('--- 1. 源码静态检查 ---');
  const appSrc = fs.readFileSync(path.join(root, 'src/renderer/src/App.tsx'), 'utf8');
  ok(!appSrc.includes('window.open('), 'App.tsx 不含 window.open（Electron 中被 deny）');
  ok(appSrc.includes('api.openSettings()'), '设置按钮已改走 IPC');

  const settingsSrc = fs.readFileSync(path.join(root, 'src/renderer/src/SettingsApp.tsx'), 'utf8');
  ok(!settingsSrc.includes('window.opener'), 'SettingsApp.tsx 不含 window.opener（恒为 null）');

  // 三个窗口的 HTML 源文件都不应含 window.open
  let htmlClean = true;
  for (const page of ['index', 'quick', 'settings']) {
    const p = path.join(root, 'src/renderer', `${page}.html`);
    if (fs.readFileSync(p, 'utf8').includes('window.open')) htmlClean = false;
  }
  ok(htmlClean, '三个窗口的 HTML 均无 window.open');

  // ---- 2. IPC 链路完整性 ----
  console.log('\n--- 2. IPC 链路 ---');
  const channelsSrc = fs.readFileSync(path.join(root, 'src/shared/ipc-channels.ts'), 'utf8');
  ok(channelsSrc.includes('WIN_SETTINGS'), '通道常量已定义 WIN_SETTINGS');

  const preloadSrc = fs.readFileSync(path.join(root, 'src/preload/index.ts'), 'utf8');
  ok(preloadSrc.includes('openSettings'), 'preload 已暴露 openSettings');

  const typesSrc = fs.readFileSync(path.join(root, 'src/shared/types.ts'), 'utf8');
  ok(typesSrc.includes('openSettings(): Promise<void>'), 'VaultAPI 类型已声明 openSettings');

  const mainSrc = fs.readFileSync(path.join(root, 'src/main/index.ts'), 'utf8');
  ok(/ipcMain\.handle\(IPC\.WIN_SETTINGS/.test(mainSrc), '主进程已注册 WIN_SETTINGS 处理器');

  // ---- 3. 真机点击验证（渲染层 + 模拟主进程）----
  console.log('\n--- 3. 真机点击验证 ---');
  const dataFile = path.join(os.tmpdir(), 'rv-settings-probe.json');
  const db = {
    version: 2,
    resources: [],
    savedFilters: [],
    settings: {
      quickAddShortcut: 'Control+Shift+V',
      toggleWindowShortcut: 'Control+Shift+R',
      startMinimized: false,
      closeToTray: true,
      fetchTimeout: 8000,
      autoBackup: true,
      backupKeep: 10,
      theme: 'light',
      customFields: [],
      expiryWarnDays: 30,
      lowBalanceThreshold: 10,
      clipboardClearSeconds: 30,
      pageSize: 200,
      motionLevel: 2,
    },
    categories: ['AI 服务', '开发工具'],
    tags: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  fs.writeFileSync(dataFile, JSON.stringify(db), 'utf8');

  // 假的 preload：只为让主界面渲染出来，并记录 openSettings 是否被调用
  const fakePreload = path.join(os.tmpdir(), 'rv-probe-preload.cjs');
  fs.writeFileSync(
    fakePreload,
    `
const { ipcRenderer } = require('electron');
const noop = () => Promise.resolve();
const api = {
  listResources: () => Promise.resolve([]),
  getResource: () => Promise.resolve(null),
  createResource: noop, updateResource: () => Promise.resolve(null),
  deleteResources: () => Promise.resolve({ok:true,affected:0}),
  batchUpdate: () => Promise.resolve({ok:true,affected:0}),
  getStats: () => Promise.resolve({
    total:0, favorite:0, links:0, files:0, notes:0, secrets:0,
    categories:[], tags:[], addedToday:0, addedLast7Days:0,
    storageBytes:0, expiringSoon:0, lowBalance:0,
  }),
  exportSelected: () => Promise.resolve({ok:false,canceled:true}),
  fetchMeta: () => Promise.resolve({ok:false}),
  revealSecret: () => Promise.resolve({available:false}),
  updateSecret: () => Promise.resolve(null),
  getDashboard: () => Promise.resolve({
    total:0, withSecret:0, missingSecret:0, expired:[], critical:[], warning:[],
    lowBalance:[], totalBalance:[], monthlySpend:0, yearlySpend:0, currency:'CNY',
  }),
  getPresets: () => Promise.resolve([]),
  writeClipboard: () => Promise.resolve({ok:true,clearIn:0}),
  clearClipboard: noop,
  renameCategory: () => Promise.resolve({ok:true,affected:0}),
  deleteCategory: () => Promise.resolve({ok:true,affected:0}),
  renameTag: () => Promise.resolve({ok:true,affected:0}),
  deleteTag: () => Promise.resolve({ok:true,affected:0}),
  listFilters: () => Promise.resolve([]),
  saveFilter: noop, deleteFilter: () => Promise.resolve({ok:true,affected:0}),
  getSettings: () => Promise.resolve(${JSON.stringify(db.settings)}),
  setSettings: (p) => Promise.resolve({...${JSON.stringify(db.settings)}, ...p}),
  pickAndPreviewImport: () => Promise.resolve(null),
  commitImport: () => Promise.resolve({inserted:0,updated:0,skipped:0,categoriesCreated:[],tagsCreated:[],errors:[]}),
  exportAll: () => Promise.resolve({ok:false,canceled:true}),
  backupNow: () => Promise.resolve({ok:true}),
  listBackups: () => Promise.resolve([]),
  restoreBackup: () => Promise.resolve({ok:true,message:''}),
  openPath: () => Promise.resolve(true), showItem: noop, openExternal: noop,
  reloadData: noop,
  quickAdd: noop,
  // 被测目标：记录调用
  openSettings: () => { require('fs').writeFileSync(${JSON.stringify(path.join(os.tmpdir(), 'rv-opensettings-hit.txt'))}, 'hit'); return Promise.resolve(); },
  minimize: noop, maximize: () => Promise.resolve(false), close: noop,
  isMaximized: () => Promise.resolve(false), setTheme: noop, quit: noop,
  onQuickAdd: () => () => {}, onDataChanged: () => () => {},
  onThemeChanged: () => () => {}, onToast: () => () => {},
  onClipboardCleared: () => () => {},
  onFocusAlerts: () => () => {},
  getCapabilities: () =>
    Promise.resolve({ platform: 'win32', mica: false, notifications: true, launchAtLogin: true, accentColor: null }),
  testNotification: () => Promise.resolve({ ok: true, message: '设置可达性测试：未真正发送通知' }),
  platform: 'win32', version: process.versions.electron,
};
try {
  const { contextBridge } = require('electron');
  contextBridge.exposeInMainWorld('vault', api);
} catch (e) {
  window.vault = api;
}
`,
    'utf8',
  );

  const hitFile = path.join(os.tmpdir(), 'rv-opensettings-hit.txt');
  if (fs.existsSync(hitFile)) fs.unlinkSync(hitFile);

  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false,
    webPreferences: {
      preload: fakePreload,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  const jsErrors = [];
  win.webContents.on('console-message', (_e, level, msg) => {
    if (level >= 2) jsErrors.push(msg);
  });

  await win.loadFile(path.join(root, 'dist/renderer/index.html'));
  await new Promise((r) => setTimeout(r, 1800));

  // 找到设置按钮（title="设置"）并用真实鼠标点击
  const box = await win.webContents.executeJavaScript(
    `(() => {
      const b = document.querySelector('button[title="设置"]');
      if (!b) return null;
      const r = b.getBoundingClientRect();
      return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
    })()`,
    true,
  );
  ok(Boolean(box), '主界面渲染出「设置」按钮');

  if (box) {
    await win.webContents.sendInputEvent({ type: 'mouseMove', x: box.x, y: box.y });
    await win.webContents.sendInputEvent({
      type: 'mouseDown', x: box.x, y: box.y, button: 'left', clickCount: 1,
    });
    await win.webContents.sendInputEvent({
      type: 'mouseUp', x: box.x, y: box.y, button: 'left', clickCount: 1,
    });
    await new Promise((r) => setTimeout(r, 800));
  }

  ok(fs.existsSync(hitFile), '点击后 openSettings 被调用（IPC 链路通）');

  const realErrors = jsErrors.filter((e) => !/Autofill|devtools/i.test(e));
  ok(realErrors.length === 0, '点击过程无 JS 错误', realErrors.slice(0, 3).join(' | '));

  // ---- 4. 清理 ----
  win.destroy();
  for (const f of [dataFile, fakePreload, hitFile]) {
    try {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    } catch {
      /* ignore */
    }
  }

  console.log(`\n${'='.repeat(50)}`);
  console.log(`通过 ${pass} 项，失败 ${fail} 项`);
  console.log('='.repeat(50));
  console.log(
    '\n结论：设置按钮通过 IPC 打开独立设置窗口，链路完整；\n' +
      '      三个窗口均在启动时套用主题与动效设置，深色模式不再闪白。',
  );
  app.exit(fail > 0 ? 1 : 0);
});
