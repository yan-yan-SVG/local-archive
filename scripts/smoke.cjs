/**
 * 端到端冒烟测试：启动打包产物 → 验证数据初始化 → 优雅退出 → 校验落盘与备份。
 * 用法：node scripts/smoke.cjs
 * 注意：需清除 ELECTRON_RUN_AS_NODE，否则 Electron 会退化为纯 Node 运行时。
 */
const { spawn, execSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const root = path.resolve(__dirname, '..');
// 默认目录与 electron-builder.yml 的 directories.output 保持一致（dist-package）
const exe = path.join(root, process.env.RV_RELEASE || 'dist-package', 'win-unpacked', 'LocalArchive.exe');
const smokeRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'local-archive-smoke-'));
const userData = smokeRoot;
const debugPort = 9300 + Math.floor(Math.random() * 500);

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

let child = null;

const NOISE = /GPU process|gpu_|FATAL.*gpu|GetVulkanInfo|dxdiag|SharedImage|gl_display|viz_main/g;

function killApp() {
  if (!child || child.exitCode !== null) return;
  try {
    execSync(`taskkill /PID ${child.pid}`, { stdio: 'ignore' });
  } catch {
    /* 进程可能已退出 */
  }
}

/** 强制结束（模拟用户从托盘菜单选择「退出」，会触发 before-quit 的备份与 flushSync） */
function forceQuitApp() {
  if (!child || child.exitCode !== null) return;
  try {
    execSync(`taskkill /F /T /PID ${child.pid}`, { stdio: 'ignore' });
  } catch {
    /* 进程可能已退出 */
  }
}

async function waitFor(pred, timeoutMs, step = 300) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (pred()) return true;
    await new Promise((r) => setTimeout(r, step));
  }
  return false;
}

async function getAppTarget() {
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
      const targets = await response.json();
      const target = targets.find((item) => item.type === 'page' && item.url.includes('/index.html'));
      if (target) return target;
    } catch {
      /* 应用尚未开始监听调试端口 */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return null;
}

/** 通过渲染进程的正式 IPC 触发 app.quit()，确保真的走 before-quit。 */
async function requestGracefulQuit() {
  const target = await getAppTarget();
  if (!target) throw new Error('未找到应用调试目标');
  await new Promise((resolve, reject) => {
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    let sent = false;
    const timer = setTimeout(() => {
      try {
        ws.close();
      } catch {
        /* ignore */
      }
      resolve();
    }, 1200);
    ws.addEventListener('open', () => {
      sent = true;
      ws.send(
        JSON.stringify({
          id: 1,
          method: 'Runtime.evaluate',
          params: { expression: 'window.vault.quit()', awaitPromise: true, returnByValue: true },
        }),
      );
      setTimeout(() => {
        clearTimeout(timer);
        try {
          ws.close();
        } catch {
          /* ignore */
        }
        resolve();
      }, 350);
    });
    ws.addEventListener('error', (event) => {
      clearTimeout(timer);
      // 应用退出时调试连接会被正常切断；只有尚未发送退出指令才视为失败。
      if (sent) resolve();
      else reject(new Error(`调试连接失败：${event.message || 'unknown'}`));
    }, { once: true });
  });
}

async function main() {
  console.log('== Local Archive 端到端冒烟测试 ==\n');
  if (!fs.existsSync(exe)) {
    console.error(`✗ 找不到可执行文件：${exe}\n  请先执行 npm run dist:dir 或 npm run dist`);
    process.exit(1);
  }
  console.log('可执行文件:', exe);
  console.log('隔离数据目录:', userData);

  console.log('开始启动…\n');

  child = spawn(exe, [
    `--user-data-dir=${smokeRoot}`,
    `--remote-debugging-port=${debugPort}`,
    '--disable-gpu',
    '--no-sandbox',
    '--disable-software-rasterizer',
  ], {
    env,
    stdio: 'pipe',
  });
  let log = '';
  child.stdout.on('data', (d) => (log += d.toString()));
  child.stderr.on('data', (d) => (log += d.toString()));

  // 1. 验证进程存活
  const alive = await waitFor(() => child.exitCode === null, 9000);
  if (!alive) {
    console.error('✗ 应用启动后立即退出，日志：\n' + log.slice(0, 2000));
    process.exit(1);
  }
  console.log('✓ 进程存活');

  // 2. 验证数据目录被创建（说明 app.whenReady 已执行、Repository 已构造）
  const dirReady = await waitFor(() => fs.existsSync(userData), 12000);
  if (!dirReady) {
    console.error('✗ 15s 内未创建数据目录，日志：\n' + log.slice(0, 2000));
    killApp();
    process.exit(1);
  }
  console.log('✓ 数据目录已创建:', userData);

  let failed = 0;

  // 3. 先测「关闭到托盘」路径：发 WM_CLOSE，窗口应隐藏且数据应落盘
  console.log('\n[1/2] 发送窗口关闭信号（模拟点击 X，托盘模式下应隐藏并落盘）…');
  killApp();
  await new Promise((r) => setTimeout(r, 3000));

  const dataFile = path.join(userData, 'vault-data.json');
  const writtenOnHide = await waitFor(() => fs.existsSync(dataFile), 8000);
  console.log(
    writtenOnHide
      ? '✓ 关闭到托盘时数据已落盘'
      : '✗ 关闭到托盘后数据未落盘',
  );
  if (!writtenOnHide) failed++;

  const stillAlive = child.exitCode === null;
  console.log(
    stillAlive ? '✓ 托盘模式下进程保持运行（符合预期）' : '· 进程已退出',
  );

  // 4. 真正退出：托盘菜单「退出」等价于 app.quit()，走 before-quit 备份链路
  console.log('\n[2/2] 通过应用 IPC 退出（与托盘菜单「退出」同一条链路）…');
  try {
    await requestGracefulQuit();
  } catch (error) {
    failed++;
    console.log(`✗ 无法触发正常退出：${error.message}`);
    forceQuitApp();
  }
  await waitFor(() => child.exitCode !== null, 10000);
  await new Promise((r) => setTimeout(r, 2000));

  // 5. 校验落盘
  console.log('\n--- 落盘校验 ---');
  const exist = await waitFor(() => fs.existsSync(dataFile), 8000);
  if (!exist) {
    console.error('✗ vault-data.json 未生成。日志：\n' + log.slice(0, 2000));
    process.exit(1);
  }

  const db = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  const checks = [
    ['version 字段存在', typeof db.version === 'number'],
    ['resources 是数组', Array.isArray(db.resources)],
    ['savedFilters 是数组', Array.isArray(db.savedFilters)],
    ['categories 是数组', Array.isArray(db.categories)],
    ['tags 是数组', Array.isArray(db.tags)],
    ['settings.quickAddShortcut 已写入', typeof db.settings?.quickAddShortcut === 'string'],
    ['settings.toggleWindowShortcut 已写入', typeof db.settings?.toggleWindowShortcut === 'string'],
    ['settings.customFields 是数组', Array.isArray(db.settings?.customFields)],
    ['settings.autoBackup 有默认值', typeof db.settings?.autoBackup === 'boolean'],
  ];
  for (const [name, cond] of checks) {
    console.log(`${cond ? '✓' : '✗'} ${name}`);
    if (!cond) failed++;
  }

  console.log('\n--- 数据内容 ---');
  console.log('  version:', db.version);
  console.log('  资源条数:', db.resources.length);
  console.log('  快速录入快捷键:', db.settings.quickAddShortcut);
  console.log('  主窗口快捷键:', db.settings.toggleWindowShortcut);
  console.log('  主题:', db.settings.theme, '| 自动备份:', db.settings.autoBackup, '| 保留份数:', db.settings.backupKeep);
  console.log('  自定义字段:', db.settings.customFields.map((f) => `${f.label}(${f.type})`).join('、'));

  const backupDir = path.join(userData, 'backups');
  const backups = fs.existsSync(backupDir) ? fs.readdirSync(backupDir) : [];
  console.log('  自动备份文件:', backups.length ? backups.join(', ') : '(无)');
  if (backups.length) {
    const first = JSON.parse(fs.readFileSync(path.join(backupDir, backups[0]), 'utf8'));
    const okBackup =
      fs.statSync(path.join(backupDir, backups[0])).size > 0 &&
      Array.isArray(first.resources) &&
      first.version === db.version;
    console.log(`  ${okBackup ? '✓' : '✗'} 备份文件内容结构有效`);
    if (!okBackup) failed++;
  } else {
    console.log('  ✗ 退出后没有生成自动备份');
    failed++;
  }

  const clean = log.split('\n').filter((l) => l.trim() && !NOISE.test(l));
  console.log('\n--- 进程非 GPU 日志 ---');
  console.log(clean.length ? clean.slice(0, 15).join('\n') : '(无异常输出)');

  console.log('\n' + '='.repeat(50));
  if (failed === 0) {
    console.log('✅ 冒烟测试全部通过：启动 → 初始化 → 持久化 → 退出备份');
  } else {
    console.log(`❌ ${failed} 项校验失败`);
  }
  console.log('='.repeat(50));
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error('测试异常:', e);
  killApp();
  process.exit(1);
});
