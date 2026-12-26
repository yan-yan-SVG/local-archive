/**
 * 开发模式：并行启动 vite dev server + esbuild watch + electron。
 * electron 会在主进程代码变化时自动重启（通过 ELECTRON_ENABLE_LOGGING 与窗口重载）。
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import path from 'node:path';
import http from 'node:http';

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function run(cmd, args, opts = {}) {
  const child = spawn(cmd, args, {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    ...opts,
  });
  return child;
}

function waitFor(url, timeout = 60000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      const req = http.get(url, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) return resolve(true);
        retry();
      });
      req.on('error', retry);
      req.setTimeout(2000, () => {
        req.destroy();
        retry();
      });
    };
    const retry = () => {
      if (Date.now() - start > timeout) return reject(new Error(`等待 ${url} 超时`));
      setTimeout(tick, 500);
    };
    tick();
  });
}

const procs = [];

async function main() {
  console.log('[dev] 启动 vite dev server…');
  procs.push(run(npm, ['run', 'dev:renderer']));
  procs.push(run('node', ['scripts/build-main.mjs', '--watch']));

  await waitFor('http://localhost:5273/index.html');
  // 等待 esbuild 首次产出
  await new Promise((r) => setTimeout(r, 1800));

  console.log('[dev] 启动 electron…');
  const electronBin = require('electron');
  const child = run(electronBin, ['.'], {
    env: { ...process.env, VITE_DEV_SERVER_URL: 'http://localhost:5273', NODE_ENV: 'development' },
  });
  procs.push(child);
  child.on('close', () => shutdown(0));
}

function shutdown(code = 0) {
  for (const p of procs) {
    try {
      p.kill();
    } catch {
      /* ignore */
    }
  }
  process.exit(code);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

main().catch((e) => {
  console.error(e);
  shutdown(1);
});