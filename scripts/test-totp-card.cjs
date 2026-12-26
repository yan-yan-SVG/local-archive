/** Real React countdown regression test, isolated from user data and the clipboard. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

// Keep `npm run test:totp` usable from Node while running DOM assertions in Chromium.
if (!process.versions.electron) {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const result = require('child_process').spawnSync(require('electron'), [__filename], {
    env, stdio: 'inherit', windowsHide: true, timeout: 30000,
  });
  if (result.error) console.error(result.error.message);
  process.exit(result.status ?? 1);
}

const { app, BrowserWindow } = require('electron');
const rootDir = path.resolve(__dirname, '..');
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rv-totp-card-'));
const base = 1111111110000;
// Independent reference, using the RFC 6238 ASCII SHA-1 test seed and Node crypto.
function referenceCode(at) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const digest = crypto.createHmac('sha1', '12345678901234567890').update(counter).digest();
  const offset = digest[digest.length - 1] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1000000).padStart(6, '0');
}

app.disableHardwareAcceleration();
app.setPath('userData', path.join(tempDir, 'electron-profile'));
let win;
const watchdog = setTimeout(() => {
  console.error('2FA countdown test timed out');
  finish(1);
}, 25000);
let finished = false;
function finish(code) {
  if (finished) return;
  finished = true;
  clearTimeout(watchdog);
  if (win && !win.isDestroyed()) win.destroy();
  // tempDir is created by mkdtemp above and contains only this test's files.
  try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch { /* profile may still be locked */ }
  app.exit(code);
}

async function main() {
  const componentPath = path.join(rootDir, 'src/renderer/src/components/TotpCard.tsx');
  const source = `
    import React, { act } from 'react';
    import { createRoot } from 'react-dom/client';
    import { TotpCard } from ${JSON.stringify(componentPath.replace(/\\/g, '/'))};
    window.IS_REACT_ACT_ENVIRONMENT = true;
    const BASE = ${base};
    const SEED = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    const expected = ${JSON.stringify(Object.fromEntries([0, 30000, 120000, 150000, 180000].map(n => [n, referenceCode(base + n)])))};
    let now = BASE + 450;
    let nextTimer = 1;
    const timers = new Map();
    const originalNow = Date.now;
    const originalSetTimeout = window.setTimeout;
    const originalClearTimeout = window.clearTimeout;
    Date.now = () => now;
    window.setTimeout = (callback, delay = 0, ...args) => {
      const id = nextTimer++;
      timers.set(id, { at: now + Math.max(0, Number(delay)), callback: () => callback(...args) });
      return id;
    };
    window.clearTimeout = id => timers.delete(id);
    let hidden = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    const focusListeners = new Set();
    const visibilityListeners = new Set();
    const originalWindowAdd = window.addEventListener;
    const originalWindowRemove = window.removeEventListener;
    const originalDocumentAdd = document.addEventListener;
    const originalDocumentRemove = document.removeEventListener;
    window.addEventListener = function(type, listener, options) {
      if (type === 'focus') focusListeners.add(listener);
      return originalWindowAdd.call(this, type, listener, options);
    };
    window.removeEventListener = function(type, listener, options) {
      if (type === 'focus') focusListeners.delete(listener);
      return originalWindowRemove.call(this, type, listener, options);
    };
    document.addEventListener = function(type, listener, options) {
      if (type === 'visibilitychange') visibilityListeners.add(listener);
      return originalDocumentAdd.call(this, type, listener, options);
    };
    document.removeEventListener = function(type, listener, options) {
      if (type === 'visibilitychange') visibilityListeners.delete(listener);
      return originalDocumentRemove.call(this, type, listener, options);
    };
    window.__copies = [];
    window.__clears = 0;
    window.__reveals = 0;
    const results = [];
    const check = (name, condition, detail = '') => results.push({ name, pass: Boolean(condition), detail });
    const view = () => ({
      code: document.querySelector('.totp-code')?.textContent.replace(/\\s/g, '') ?? '',
      remaining: Number(document.querySelector('.totp-ring-num')?.textContent),
      ttl: document.querySelector('.totp-ttl')?.textContent.trim(),
      dash: document.querySelector('.totp-ring circle:last-child')?.getAttribute('stroke-dasharray'),
    });
    const root = createRoot(document.getElementById('root'));
    async function render(seed) {
      await act(async () => root.render(<TotpCard resourceId="test-account" seed={seed} />));
    }
    // Simulate normal delivery; each timeout reads wall time, not an artificial decrement.
    async function advance(to) {
      let count = 0;
      while (true) {
        const due = [...timers].filter(([, timer]) => timer.at <= to).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        if (++count > 500) throw new Error('Timer loop did not settle');
        now = due[1].at;
        timers.delete(due[0]);
        await act(async () => due[1].callback());
      }
      now = to;
    }
    // Simulate a suspended window delivering an overdue callback at the actual resumed time.
    async function deliverLate(to) {
      now = to;
      const due = [...timers].filter(([, timer]) => timer.at <= now).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) throw new Error('Expected a countdown timer');
      timers.delete(due[0]);
      await act(async () => due[1].callback());
    }
    window.__totpRegression = (async () => {
      try {
        await render(null);
        check('Idle card does not start a clock or decrypt automatically',
          timers.size === 0 && window.__reveals === 0 && Boolean(document.querySelector('.totp-card.idle')));
        await render(SEED);
        check('Initial code and countdown use the same timestamp', view().remaining === 30 && view().code === expected[0]);
        await advance(BASE + 999);
        check('Opening at a millisecond offset keeps the current second', view().remaining === 30);
        await advance(BASE + 1000);
        check('Countdown decreases without any click at the next real second', view().remaining === 29 && view().ttl === '29s');
        await advance(BASE + 3000);
        check('Countdown continues each second while the code stays constant', view().remaining === 27 && view().code === expected[0]);
        await advance(BASE + 29000);
        check('Last second is displayed before expiration', view().remaining === 1 && view().code === expected[0]);
        await advance(BASE + 30000);
        check('At the 30-second boundary code and countdown reset together',
          view().remaining === 30 && view().code === expected[30000] && expected[30000] !== expected[0] && view().dash === '94.2 94.2');
        await deliverLate(BASE + 120450);
        check('An overdue timer skips missed cycles using the actual clock', view().remaining === 30 && view().code === expected[120000]);
        now = BASE + 150250;
        await act(async () => window.dispatchEvent(new Event('focus')));
        check('Focus resynchronizes code and countdown before a pending timeout', view().remaining === 30 && view().code === expected[150000]);
        check('Focus rescheduling leaves one countdown timer', timers.size === 1);
        hidden = true;
        now = BASE + 180250;
        await act(async () => document.dispatchEvent(new Event('visibilitychange')));
        check('A hidden visibility event leaves the last rendered code alone', view().code === expected[150000]);
        hidden = false;
        await act(async () => document.dispatchEvent(new Event('visibilitychange')));
        check('Becoming visible resynchronizes from the actual clock', view().remaining === 30 && view().code === expected[180000]);
        await advance(BASE + 180999);
        check('Resuming at a millisecond offset preserves the remaining second', view().remaining === 30);
        await advance(BASE + 181000);
        check('Resumed countdown is aligned to the next real second', view().remaining === 29);
        // Advance the wall clock without delivering the pending timer: rendered code is stale.
        now = BASE + 240050;
        await act(async () => document.querySelector('.totp-code').click());
        check('Copy uses the current code when rendered state missed a boundary',
          window.__copies.at(-1)?.text === ${JSON.stringify(referenceCode(base + 240050))} && window.__copies.at(-1)?.sensitive === true);
        check('Copy also brings the visible countdown and code up to date',
          view().remaining === 30 && view().code === ${JSON.stringify(referenceCode(base + 240050))});
        // Drain the existing copied-feedback timeout, then isolate countdown cleanup.
        await advance(BASE + 241700);
        const clearButton = [...document.querySelectorAll('button')].find(button => button.textContent === '清除');
        await act(async () => clearButton.click());
        check('Clear removes the visible seed, clock and listeners',
          Boolean(document.querySelector('.totp-card.idle')) && timers.size === 0 && focusListeners.size === 0 && visibilityListeners.size === 0 && window.__clears === 1);
        const revealButton = [...document.querySelectorAll('button')].find(button => button.textContent === '生成验证码');
        await act(async () => revealButton.click());
        check('Revealing again restarts exactly one clock', window.__reveals === 1 && timers.size === 1 && focusListeners.size === 1 && visibilityListeners.size === 1);
        await act(async () => root.unmount());
        check('Unmount cancels countdown and removes wake-up listeners', timers.size === 0 && focusListeners.size === 0 && visibilityListeners.size === 0);
        await act(async () => {
          window.dispatchEvent(new Event('focus'));
          document.dispatchEvent(new Event('visibilitychange'));
        });
        check('Wake-up events after unmount do not recreate a timer', timers.size === 0);
        return results;
      } finally {
        Date.now = originalNow;
        window.setTimeout = originalSetTimeout;
        window.clearTimeout = originalClearTimeout;
        window.addEventListener = originalWindowAdd;
        window.removeEventListener = originalWindowRemove;
        document.addEventListener = originalDocumentAdd;
        document.removeEventListener = originalDocumentRemove;
        delete document.hidden;
      }
    })();
  `;
  await require('esbuild').build({
    stdin: { contents: source, loader: 'tsx', resolveDir: rootDir },
    outfile: path.join(tempDir, 'test.js'), bundle: true, platform: 'browser', format: 'iife',
    jsx: 'automatic', define: { 'process.env.NODE_ENV': '"development"' }, logLevel: 'warning',
    plugins: [{
      name: 'isolated-component-api',
      setup(build) {
        build.onResolve({ filter: /^(\.\.\/lib|\.\/Toast)$/ }, args => {
          if (path.resolve(args.importer) === componentPath) return { path: args.path, namespace: 'mock' };
        });
        build.onLoad({ filter: /.*/, namespace: 'mock' }, args => ({
          contents: args.path === './Toast'
            ? 'export const useToast = () => () => {};'
            : `export const api = {
                revealSecret: async () => { window.__reveals += 1; return { totpSecret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', failedFields: [] }; },
                writeClipboard: async (text, sensitive) => { window.__copies.push({ text, sensitive }); return { clearIn: 0 }; },
                clearClipboard: async () => { window.__clears += 1; },
              };`,
          loader: 'js',
        }));
      },
    }],
  });
  fs.writeFileSync(path.join(tempDir, 'index.html'), '<!doctype html><meta charset="UTF-8"><div id="root"></div><script src="test.js"></script>');
  win = new BrowserWindow({
    width: 480, height: 220, show: false,
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  const jsErrors = [];
  win.webContents.on('console-message', details => {
    if (['warning', 'error'].includes(details.level) && !/Electron Security Warning/.test(details.message)) jsErrors.push(details.message);
  });
  await win.loadFile(path.join(tempDir, 'index.html'));
  const results = await win.webContents.executeJavaScript('window.__totpRegression');
  for (const result of results) console.log(`  ${result.pass ? '✅' : '❌'} ${result.name}${result.detail ? ': ' + result.detail : ''}`);
  for (const error of jsErrors) console.error('Renderer error: ' + error);
  const failures = results.filter(result => !result.pass).length + jsErrors.length;
  console.log(`\n2FA component: ${results.length - failures}/${results.length} checks passed`);
  finish(failures ? 1 : 0);
}

app.whenReady().then(main).catch(error => {
  console.error(error.stack || error);
  finish(1);
});
