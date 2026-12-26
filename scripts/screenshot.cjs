/**
 * UI 截图测试：用 Electron 离屏渲染真实构建产物，产出各界面截图。
 * 通过 fake-preload.cjs 注入内存数据，不启动真实主进程、不读写用户数据。
 *
 * 用法：npm run build && electron scripts/screenshot.cjs
 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const root = path.resolve(__dirname, '..');
// RV_SHOT_SCALE：放大倍率。截图默认 1x（够看、文件小，几个界面加起来才 2MB），
// 参赛演示的 PPT 要铺满 7.5 英寸宽，1x 会明显发虚，用 1.5x 重新拍一遍即可。
// RV_SHOT_OUT：换个输出目录，这样高清版不会覆盖仓库里的 1x 截图。
const scale = Number(process.env.RV_SHOT_SCALE || 1);
const outDir = process.env.RV_SHOT_OUT
  ? path.resolve(process.env.RV_SHOT_OUT)
  : path.join(root, 'screenshots');
const preload = path.join(__dirname, 'fake-preload.cjs');
// 实际落盘的截图名，最后用它统计张数
const shots = new Set();

const DAY = 86400000;
const now = Date.now();

const SEED = {
  version: 1,
  resources: [
    {
      id: 'r1',
      title: 'Vue 3组合式 API 官方指南',
      kind: 'link',
      url: 'https://cn.vuejs.org/guide/',
      category: '前端开发',
      tags: ['Vue', '框架', '必读'],
      description: 'Vue 3 官方文档，组合式 API 的完整说明与示例。',
      notes: '写组件前先查这里。注意 Composition API 与 Options API 的差异。',
      favorite: true,
      custom: { author: 'Vue 团队', rating: '高', dueDate: '' },
      createdAt: now - DAY * 12,
      updatedAt: now - 3600000 * 3,
      source: 'quick',
      siteName: 'cn.vuejs.org',
    },
    {
      id: 'r2',
      title: 'D盘项目设计稿（主界面 v3）',
      kind: 'file',
      filePath: 'D:\\设计\\项目\\主界面-v3.psd',
      category: '设计',
      tags: ['UI', '待处理'],
      description: '最新一版主界面设计稿，含深色主题配色方案。',
      favorite: true,
      custom: { author: '设计组', rating: '高', dueDate: '2026-10-20' },
      createdAt: now - DAY * 3,
      updatedAt: now - DAY,
      source: 'quick',
    },
    {
      id: 'r3',
      title: 'SQLite FTS5 中文分词方案对比',
      kind: 'link',
      url: 'https://example.com/sqlite-fts5-chinese',
      category: '技术调研',
      tags: ['SQLite', '全文检索', '数据库'],
      description: '对比 unicode61、trigram、ICU 三种分词器在中文场景下的表现。',
      notes: '结论：FTS5 默认分词器不切中文，必须换 trigram 或加载 ICU 扩展。',
      favorite: false,
      custom: { author: '自己', rating: '中', dueDate: '' },
      createdAt: now - DAY * 30,
      updatedAt: now - DAY * 8,
      source: 'import',
      siteName: 'example.com',
    },
    {
      id: 'r4',
      title: '本周待办：整理素材库分类',
      kind: 'note',
      category: '工作',
      tags: ['待办'],
      description: '',
      notes: '1. 把散落在 D 盘的素材按项目归档\n2. 清理重复图片\n3. 更新标签体系',
      favorite: false,
      custom: { author: '', rating: '高', dueDate: '2026-10-10' },
      createdAt: now - 3600000 * 6,
      updatedAt: now - 3600000 * 2,
      source: 'manual',
    },
    {
      id: 'r5',
      title: 'Electron 33 官方发布说明',
      kind: 'link',
      url: 'https://www.electronjs.org/blog/electron-33',
      category: '技术调研',
      tags: ['Electron', '桌面开发'],
      description: 'Chromium 130、Node 20.18，新增多项 API。',
      favorite: false,
      custom: { author: 'Electron Team', rating: '中', dueDate: '' },
      createdAt: now - DAY * 60,
      updatedAt: now - DAY * 45,
      source: 'quick',
      siteName: 'electronjs.org',
    },
    {
      id: 'r6',
      title: '年度技术趋势报告（PDF）',
      kind: 'file',
      filePath: 'C:\\资料\\报告\\2026技术趋势.pdf',
      category: '行业',
      tags: ['报告', '参考'],
      description: '涵盖 AI、前端、云原生三大方向。',
      favorite: false,
      custom: { author: '某研究机构', rating: '低', dueDate: '' },
      createdAt: now - DAY * 90,
      updatedAt: now - DAY * 90,
      source: 'import',
    },
  {
      id: 's1',
      title: 'OpenAI API（生产环境）',
      kind: 'secret',
      url: 'https://platform.openai.com',
      category: 'AI 服务',
      tags: ['OpenAI', 'AI', '生产'],
      description: '主力模型调用，绑定 GPT-5 与 o3。',
      notes: '密钥 3 个月轮换一次，轮换后记得同步到 CI。',
      favorite: true,
      custom: { author: '平台组', rating: '高', dueDate: '' },
      createdAt: now - DAY * 40,
      updatedAt: now - DAY * 2,
      source: 'manual',
      credential: {
        provider: 'openai',
        username: 'team@example.com',
        balance: 128.5,
        currency: 'USD',
        planName: 'Pay-as-you-go',
        billingCycle: 'monthly',
        expiresAt: now + DAY * 5,
        autoRenew: true,
        quota: '每分钟 200 万 tokens',
        usedBy: ['Cursor', '内部批处理', '客户演示环境'],
      },
      secret: { mask: 'sk-••••••••3f7a', cipherValue: 'x' },
    },
    {
      id: 's2',
      title: 'Claude Pro 订阅',
      kind: 'secret',
      category: '会员订阅',
      tags: ['Claude', 'AI'],
      description: '个人主力模型，Max 5× 套餐。',
      favorite: true,
      custom: { author: '我', rating: '高', dueDate: '' },
      createdAt: now - DAY * 90,
      updatedAt: now - DAY * 5,
      source: 'manual',
      credential: {
        provider: 'claude-pro',
        balance: 3.2,
        currency: 'USD',
        planName: 'Max 5× $100/月',
        billingCycle: 'monthly',
        expiresAt: now + DAY * 2,
        autoRenew: false,
      },
      secret: { mask: '••••••••0a91', cipherValue: 'x' },
    },
    {
      id: 's3',
      title: 'DeepSeek API',
      kind: 'secret',
      category: 'AI 服务',
      tags: ['DeepSeek', 'AI'],
      description: '国内直连，日常跑批与代码补全。',
      favorite: false,
      custom: { author: '平台组', rating: '中', dueDate: '' },
      createdAt: now - DAY * 20,
      updatedAt: now - DAY * 1,
      source: 'manual',
      credential: {
        provider: 'deepseek',
        username: '13800138000',
        balance: 8.4,
        currency: 'CNY',
        billingCycle: 'monthly',
        expiresAt: now + DAY * 22,
        autoRenew: true,
        usedBy: ['代码补全脚本', '数据清洗任务'],
      },
      secret: { mask: 'sk-••••••••b2c8', cipherValue: 'x' },
    },
    {
      id: 's4',
      title: '阿里云百炼',
      kind: 'secret',
      category: '云服务',
      tags: ['阿里云', '通义'],
      description: 'qwen-max 调用，含赠送额度。',
      favorite: false,
      custom: { author: '平台组', rating: '中', dueDate: '' },
      createdAt: now - DAY * 60,
      updatedAt: now - DAY * 12,
      source: 'manual',
      credential: {
        provider: 'dashscope',
        balance: 0,
        currency: 'CNY',
        expiresAt: now - DAY * 3,
        autoRenew: false,
      },
      // 模拟「先保存登录密码、API Key 留空」的真实场景，用于验证详情页补录入口
      secret: { cipherPassword: 'x' },
    },
    {
      id: 's5',
      title: 'JetBrains All Products',
      kind: 'secret',
      category: '开发工具',
      tags: ['JetBrains', 'IDE'],
      description: '全家桶年付，含 IDEA 与 PyCharm。',
      favorite: false,
      custom: { author: '我', rating: '中', dueDate: '' },
      createdAt: now - DAY * 200,
      updatedAt: now - DAY * 30,
      source: 'manual',
      credential: {
        provider: 'jetbrains',
        planName: 'All Products Pack $228/年',
        billingCycle: 'yearly',
        expiresAt: now + DAY * 128,
        autoRenew: false,
      },
      secret: { mask: '••••••••4e17', cipherValue: 'x' },
    },
    {
      id: 's6',
      title: 'AgentRouter 中转',
      kind: 'secret',
      url: 'https://agentrouter.org',
      category: 'AI 服务',
      tags: ['AgentRouter', '中转'],
      description: 'API 中转站，含多个子账号，2FA 两步验证已开启。',
      favorite: false,
      custom: { author: '我', rating: '高', dueDate: '' },
      createdAt: now - DAY * 6,
      updatedAt: now - 3600000 * 4,
      source: 'batch',
      credential: {
        provider: 'custom',
        username: 'rapidtrial@qq.com',
        balance: 31,
        currency: 'CNY',
        billingCycle: 'monthly',
        expiresAt: now + DAY * 45,
        autoRenew: false,
      },
      secret: { mask: '••••••••M6PL', cipherValue: 'x', cipherTotp: 'x', totpDemo: true },
    },
  ],
  savedFilters: [
    { id: 'f1', name: '待读技术文章', query: { tags: ['必读'], sortBy: 'updatedAt', sortOrder: 'desc' }, createdAt: now - DAY },
    { id: 'f2', name: '高优先级待办', query: { favorite: true, sortBy: 'createdAt', sortOrder: 'desc' }, createdAt: now - DAY },
  ],
  settings: {
    quickAddShortcut: 'Control+Shift+V',
    toggleWindowShortcut: 'Control+Shift+R',
    startMinimized: false,
    closeToTray: true,
    fetchTimeout: 8000,
    autoBackup: true,
    backupKeep: 10,
    theme: 'light',
    expiryWarnDays: 30,
    lowBalanceThreshold: 10,
    clipboardClearSeconds: 30,
    pageSize: 200,
    motionLevel: 2,
    customFields: [
      { key: 'author', label: '作者/来源', type: 'text' },
      { key: 'rating', label: '重要程度', type: 'select', options: ['高', '中', '低'] },
      { key: 'dueDate', label: '计划完成日期', type: 'date' },
    ],
  },
  categories: [],
  tags: [],
  createdAt: now,
  updatedAt: now,
};

const errors = [];

function makeWindow(opts = {}) {
  // preload 与主进程共享 process.env，用它传递数据文件路径最可靠
  process.env.RV_SHOT_DATA = dataFile;
  const win = new BrowserWindow({
    width: opts.width || 1440,
    height: opts.height || 900,
    show: false,
    frame: opts.frame !== false,
    backgroundColor: '#f5f6f9',
    webPreferences: {
      preload,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  win.webContents.on('console-message', (_e, level, message) => {
    if (level >= 2) errors.push(message);
  });
  return win;
}


async function open(win, page, theme) {
  // 用 loadFile 而非 loadURL：file:// 协议下 CSP 对 script-src 'self' 的判定更稳
  await win.loadFile(path.join(root, 'dist', 'renderer', page));
  // 隐藏窗口不会推进 CSS 动画；截图是静态验收，直接让动画落到终态，
  // 否则详情面板会停在 detail-in 的 opacity:0 首帧，截成一块空白。
  await win.webContents.executeJavaScript(
    `(() => {
      const style = document.createElement('style');
      style.dataset.shotFreeze = '1';
      style.textContent = '*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition-duration:0s!important;}';
      document.head.appendChild(style);
    })()`,
    true,
  );
  // 给懒加载的 Three.js 留出本地 chunk 初始化时间，避免截到加载占位。
  await new Promise((r) => setTimeout(r, 2200));
  if (theme) {
    await win.webContents.executeJavaScript(
      `document.documentElement.setAttribute('data-theme', ${JSON.stringify(theme)})`,
    );
    await new Promise((r) => setTimeout(r, 350));
  }
}

async function shoot(win, name) {
  // 窗口是 show:false 的，隐藏窗口里 CSS 动画不推进 —— view transition 会卡在
  // 「旧内容半透明 + 新内容半透明」的中间帧上，截出来的图整体发灰。
  // 应用在过渡期间会给 <html> 挂 data-vt，等它被摘掉就说明过渡真的结束了。
  for (let i = 0; i < 40; i++) {
    const busy = await win.webContents
      .executeJavaScript(`document.documentElement.hasAttribute('data-vt')`, true)
      .catch(() => false);
    if (!busy) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  // capturePage 在部分环境下会拿到上一帧，先强制重绘并等两个 rAF
  await win.webContents.executeJavaScript(
    `new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(1))))`,
    true,
  ).catch(() => {});
  await new Promise((r) => setTimeout(r, 260));
  const img = await win.capturePage();
  const file = path.join(outDir, `${name}.png`);
  fs.writeFileSync(file, img.toPNG());
  shots.add(`${name}.png`);
  console.log(`  ✓ ${name}.png  ${(fs.statSync(file).size / 1024).toFixed(1)} KB`);
}

/** 设置输入框值并触发 React onChange */
const FILL = `
  (function(){
    const setVal = (sel, v) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    };
    const args = %ARGS%;
    return args.map(a => [a[0], setVal(a[0], a[1])]);
  })()
`;

async function fill(win, pairs) {
  await win.webContents.executeJavaScript(FILL.replace('%ARGS%', JSON.stringify(pairs)), true);
}

async function clickNav(win, label) {
  await win.webContents.executeJavaScript(
    `(() => {
      const n = [...document.querySelectorAll('.s-nav .n')].find(x => x.textContent.includes(${JSON.stringify(label)}));
      if (n) n.click();
      return !!n;
    })()`,
    true,
  );
  await new Promise((r) => setTimeout(r, 400));
}

/**
 * 把元素滚到视口中间，并返回它滚动后的位置。
 * 不用 scrollIntoView：隐藏窗口里它的分帧行为不稳定，而且无从知道到底滚到哪儿了 ——
 * 之前「关系图谱」那张图截到的其实是上面的时间轴，就是因为滚没滚成功没人检查。
 */
async function revealElement(win, selector) {
  return win.webContents.executeJavaScript(
    `(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      let node = el.parentElement;
      while (node && node !== document.documentElement) {
        const cs = getComputedStyle(node);
        if (cs.overflowY !== 'visible' && node.scrollHeight > node.clientHeight + 2) break;
        node = node.parentElement;
      }
      const scroller =
        node && node !== document.documentElement ? node : document.scrollingElement;
      const r = el.getBoundingClientRect();
      const base = scroller === document.scrollingElement ? 0 : scroller.getBoundingClientRect().top;
      scroller.scrollTop += r.top - base - (scroller.clientHeight - r.height) / 2;
      const after = el.getBoundingClientRect();
      return {
        顶部: Math.round(after.top),
        底部: Math.round(after.bottom),
        视口高: innerHeight,
        完整可见: after.top >= 0 && after.bottom <= innerHeight,
        容器: (scroller.className || scroller.tagName || '').toString().slice(0, 30),
      };
    })()`,
    true,
  );
}

/** 在 3D 舞台内扫描资源节点，返回可悬停坐标；隐藏窗口不合成真实指针，直接派发同形事件。 */
async function findOrbitHover(win, area, columns = 7, rows = 6) {
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const x = Math.round(area.x + area.width * (0.06 + (column / (columns - 1)) * 0.88));
      const y = Math.round(area.y + area.height * (0.1 + (row / (rows - 1)) * 0.8));
      await win.webContents.executeJavaScript(
        `document.querySelector('.vault-scene')?.dispatchEvent(new PointerEvent('pointermove', {
          bubbles: true, clientX: ${x}, clientY: ${y}, pointerType: 'mouse',
        }))`,
        true,
      );
      await new Promise((resolve) => setTimeout(resolve, 80));
      const state = await win.webContents.executeJavaScript(
        `(() => {
          const host = document.querySelector('.vault-scene');
          return {
            active: host?.dataset.orbitActive || '',
            title: document.querySelector('.vault-resource-tip b')?.textContent || '',
          };
        })()`,
        true,
      );
      if (state.active && state.title) return { x, y, ...state };
    }
  }
  return null;
}

async function main() {
  console.log('== UI 截图测试 ==\n');

  fs.mkdirSync(outDir, { recursive: true });
  dataFile = path.join(os.tmpdir(), 'rv-shot-data.json');
  fs.writeFileSync(dataFile, JSON.stringify(SEED), 'utf8');

  // 1. 主界面（浅色）
  const main = makeWindow();
  await open(main, 'index.html', 'light');
  await shoot(main, '01-主界面-浅色');

  // 1.1 3D 资源轨道：环绕物必须对应真实资源，支持悬停识别与点击定位
  {
    const orbit = await main.webContents.executeJavaScript(
      `(() => {
        const host = document.querySelector('.vault-scene');
        if (!host) return null;
        const r = host.getBoundingClientRect();
        host.focus();
        host.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
        return {
          count: Number(host.dataset.orbitCount || 0),
          x: r.left,
          y: r.top,
          width: r.width,
          height: r.height,
        };
      })()`,
      true,
    );
    await new Promise((r) => setTimeout(r, 180));
    const keyboardTip = await main.webContents.executeJavaScript(
      `(() => {
        const host = document.querySelector('.vault-scene');
        return {
          active: host?.dataset.orbitActive || '',
          title: document.querySelector('.vault-resource-tip b')?.textContent || '',
        };
      })()`,
      true,
    );
    console.log(`  （资源轨道节点：${orbit?.count ?? 0}，键盘悬停：${keyboardTip.title || '无'}）`);
    if (!orbit || orbit.count !== 12) errors.push(`资源轨道节点数异常：${orbit?.count ?? 0}`);
    if (!keyboardTip.active || !keyboardTip.title) errors.push('资源轨道键盘悬停未显示资源名称');

    // 扫过舞台，确认 WebGL 射线拾取与悬停提示可用
    let hoverPoint = null;
    if (orbit) {
      await main.webContents.executeJavaScript(
        `(() => {
          const host = document.querySelector('.vault-scene');
          host?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          host?.blur();
        })()`,
        true,
      );
      hoverPoint = await findOrbitHover(main, orbit);
    }
    console.log(`  （鼠标悬停：${hoverPoint?.title || '未命中'}）`);
    if (!hoverPoint) {
      errors.push('资源轨道鼠标悬停未命中任何资源');
    } else {
      // 先点击定位（悬停状态刚建立，节点位置最稳定），再回来看悬停截图。
      await main.webContents.executeJavaScript(
        `document.querySelector('.vault-scene')?.dispatchEvent(new MouseEvent('click', {
          bubbles: true, clientX: ${hoverPoint.x}, clientY: ${hoverPoint.y}, button: 0,
        }))`,
        true,
      );
      await new Promise((r) => setTimeout(r, 500));
      const picked = await main.webContents.executeJavaScript(
        `document.querySelector('.d-title-input')?.value || ''`,
        true,
      );
      console.log(`  （点击定位：${picked || '未打开详情'}）`);
      if (!picked) errors.push('点击资源轨道节点后未定位到资源详情');
      await main.webContents.executeJavaScript(
        `document.querySelector('[title="关闭详情"]')?.click()`,
        true,
      );
      await new Promise((r) => setTimeout(r, 1000));
      const visualHover = await findOrbitHover(main, orbit, 9, 7);
      if (visualHover) await shoot(main, '01b-资源轨道-悬停');
      else errors.push('资源轨道悬停截图未命中资源');
    }
  }

  // 2. 详情面板
  await main.webContents.executeJavaScript(
    `(() => {
      const rows = [...document.querySelectorAll('.list-row')];
      if (!rows.length) return false;
      rows[0].dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
      return true;
    })()`,
    true,
  );
  await new Promise((r) => setTimeout(r, 500));
  await shoot(main, '02-详情面板');

  // 3. 右键菜单
  await main.webContents.executeJavaScript(
    `(() => {
      const row = document.querySelector('.list-row');
      if (!row) return false;
      const r = row.getBoundingClientRect();
      row.dispatchEvent(new MouseEvent('contextmenu', {
        bubbles: true, cancelable: true, clientX: r.left + 260, clientY: r.top + 8,
      }));
      return true;
    })()`,
    true,
  );
  await new Promise((r) => setTimeout(r, 500));
  await shoot(main, '03-右键菜单');
  await main.webContents.executeJavaScript(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))`, true);
  await new Promise((r) => setTimeout(r, 250));

  // 4. 搜索 + 批量选择态
  await fill(main, [['.search-box input', '设计']]);
  await new Promise((r) => setTimeout(r, 600));
  await shoot(main, '04-全文搜索');

  await fill(main, [['.search-box input', '']]);
  await new Promise((r) => setTimeout(r, 500));
  await main.webContents.executeJavaScript(
    `(() => {
      const rows = [...document.querySelectorAll('.list-row')].slice(0, 3);
      rows.forEach(r => r.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 })));
      return rows.length;
    })()`,
    true,
  );
  await new Promise((r) => setTimeout(r, 450));
  await shoot(main, '05-批量操作栏');

  // 5. 深色主题（等足过渡动画结束，避免抓到半透明中间帧）
  await main.webContents.executeJavaScript(
    `document.documentElement.style.setProperty('transition','none')`, true,
  );
  await main.webContents.executeJavaScript(`document.documentElement.setAttribute('data-theme','dark')`, true);
  await new Promise((r) => setTimeout(r, 1200));
  await shoot(main, '06-主界面-深色');
  await main.webContents.executeJavaScript(`document.documentElement.setAttribute('data-theme','light')`, true);
  await new Promise((r) => setTimeout(r, 300));

  // 5.5 凭证列表：筛选到凭证类型
  await main.webContents.executeJavaScript(
    `(() => {
      const items = [...document.querySelectorAll('.side-item')];
      const target = items.find(i => i.textContent.includes('全部凭证'));
      if (target) target.click();
    })()`,
    true,
  );
  await new Promise((r) => setTimeout(r, 900));
  await shoot(main, '06b-凭证列表');

  // 5.6 订阅看板
  // 用真实鼠标事件点击（React 合成事件需要完整事件序列）
  {
    const box = await main.webContents.executeJavaScript(
      `(() => {
        const b = [...document.querySelectorAll('.vs-btn')].find(x => x.textContent.includes('看板'));
        if (!b) return null;
        const r = b.getBoundingClientRect();
        return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
      })()`,
      true,
    );
    if (box) {
      await main.webContents.sendInputEvent({ type: 'mouseMove', x: box.x, y: box.y });
      await main.webContents.sendInputEvent({ type: 'mouseDown', x: box.x, y: box.y, button: 'left', clickCount: 1 });
      await main.webContents.sendInputEvent({ type: 'mouseUp', x: box.x, y: box.y, button: 'left', clickCount: 1 });
      console.log(`  （看板按钮点击于 ${box.x},${box.y}）`);
    } else {
      console.log('  （未找到看板按钮）');
    }
  }
  await new Promise((r) => setTimeout(r, 1600));
  const onBoard = await main.webContents.executeJavaScript(
    `!!document.querySelector('.board .tl-svg')`, true,
  );
  console.log(`  （看板+时间轴是否渲染：${onBoard}）`);
  await shoot(main, '06c-订阅看板');

  // 5.6b 展开「凭证关系图谱」并等力导向布局稳定
  {
    const toggled = await main.webContents.executeJavaScript(
      `(() => {
        const t = [...document.querySelectorAll('.bs-toggle')].find(x => x.textContent.includes('凭证关系图谱'));
        if (t) t.click();
        return !!t;
      })()`,
      true,
    );
    console.log(`  （关系图谱开关点击：${toggled}）`);
    await new Promise((r) => setTimeout(r, 5000));
    const hasGraph = await main.webContents.executeJavaScript(
      `(() => {
        const host = document.querySelector('.graph-host');
        if (!host || !host.querySelector('canvas')) return false;
        return true;
      })()`, true,
    );
    const where = hasGraph ? await revealElement(main, '.graph-host') : null;
    console.log(`  （关系图谱是否渲染：${hasGraph}，位置：${JSON.stringify(where)}）`);
    if (hasGraph && where && !where.完整可见) errors.push('关系图谱没有滚进视口，截图里看不到它');
    await new Promise((r) => setTimeout(r, 600));
    await shoot(main, '06l-关系图谱');
  }

  // 5.6c 切到「星图」：零 WebGL 的三维视图（d3-force-3d 算布局 + Canvas2D 自投影）
  {
    // 主题 Token 里有 oklch()，Canvas 不认的话会静默画成黑块，先确认一次
    const oklchOk = await main.webContents.executeJavaScript(
      `(() => {
        const c = document.createElement('canvas').getContext('2d');
        c.fillStyle = 'oklch(0.5741 0.2015 262)';
        return c.fillStyle;
      })()`,
      true,
    );
    console.log(`  （Canvas 认不认 oklch：${oklchOk}）`);

    const switched = await main.webContents.executeJavaScript(
      `(() => {
        const b = [...document.querySelectorAll('.graph-mode .vs-btn')].find(x => x.textContent.includes('星图'));
        if (b) b.click();
        return !!b;
      })()`,
      true,
    );
    await new Promise((r) => setTimeout(r, 2000));
    // 画布非空校验：力导向没跑起来时是一张空白画布，截图上看不出来。
    // 顺带统计「彩色像素」：主题 Token 解析失败时（比如把 --accent 查成了 accent），
    // 四种节点会一起退成同一个灰，画面照样热闹，只有颜色统计能戳穿它。
    const galaxy = await main.webContents.executeJavaScript(
      `(() => {
        const c = document.querySelector('.galaxy-canvas');
        if (!c) return null;
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        let painted = 0;
        const hues = new Set();
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] === 0) continue;
          painted++;
          const r = d[i], g = d[i + 1], b = d[i + 2];
          const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
          if (mx - mn < 24) continue;
          const h = Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b) * 57.2958;
          hues.add(Math.round(((h + 360) % 360) / 45));
        }
        return { 尺寸: c.width + 'x' + c.height, 已着色像素: painted, 色相种类: hues.size };
      })()`,
      true,
    );
    console.log(`  （切换到星图：${switched}，画布：${JSON.stringify(galaxy)}）`);
    const stage = await revealElement(main, '.galaxy-stage');
    console.log(`  （星图舞台位置：${JSON.stringify(stage)}）`);
    if (!galaxy || galaxy.已着色像素 === 0) errors.push('凭证星图画布是空的');
    else if (galaxy.色相种类 < 3) {
      errors.push(`凭证星图只有 ${galaxy.色相种类} 种色相，语义配色没生效（检查 canvasColor 的 CSS 变量解析）`);
    }
    await new Promise((r) => setTimeout(r, 500));
    await shoot(main, '06m-凭证星图');
  }

  // 5.7 看板（深色）
  // 先趁还在星图模式补一张深色星图：星图的节点颜色、光晕、深度渐隐
  // 在深色底上才是主要使用场景，浅色那张说明不了问题
  await main.webContents.executeJavaScript(`document.documentElement.setAttribute('data-theme','dark')`, true);
  await new Promise((r) => setTimeout(r, 600));
  await shoot(main, '06n-凭证星图-深色');
  // 再看板本身：退回平面并把图谱收起，否则这张「订阅看板」截到的还是星图
  await main.webContents.executeJavaScript(
    `(() => {
      const flat = [...document.querySelectorAll('.graph-mode .vs-btn')].find(x => x.textContent.includes('平面'));
      if (flat) flat.click();
      const t = [...document.querySelectorAll('.bs-toggle')].find(x => x.textContent.includes('凭证关系图谱'));
      if (t && t.getAttribute('aria-expanded') === 'true') t.click();
      return true;
    })()`,
    true,
  );
  await new Promise((r) => setTimeout(r, 900));
  // 收起图谱后滚动位置会停在半空，回到顶部才能和浅色那张（06c）对齐
  await main.webContents.executeJavaScript(
    `(() => {
      const el = document.querySelector('.bs-toggle');
      let node = el && el.parentElement;
      while (node && node !== document.documentElement) {
        if (getComputedStyle(node).overflowY !== 'visible' && node.scrollHeight > node.clientHeight + 2) {
          node.scrollTop = 0;
          return node.scrollTop;
        }
        node = node.parentElement;
      }
      return null;
    })()`,
    true,
  );
  await main.webContents.executeJavaScript(`document.documentElement.setAttribute('data-theme','dark')`, true);
  await new Promise((r) => setTimeout(r, 600));
  await shoot(main, '06d-订阅看板-深色');
  await main.webContents.executeJavaScript(`document.documentElement.setAttribute('data-theme','light')`, true);
  await new Promise((r) => setTimeout(r, 400));

  // 5.8 回到列表并打开凭证编辑弹窗
  await main.webContents.executeJavaScript(
    `(() => {
      const b = [...document.querySelectorAll('.vs-btn')].find(x => x.textContent.includes('列表'));
      if (b) b.click();
    })()`,
    true,
  );
  await new Promise((r) => setTimeout(r, 700));
  // 强制浅色主题
  await main.webContents.executeJavaScript(`document.documentElement.setAttribute('data-theme','light')`, true);
  await new Promise((r) => setTimeout(r, 400));
  // 选中带使用方登记的 OpenAI 凭据，验证详情页使用方区块
  await main.webContents.executeJavaScript(
    `(() => {
      const rows = [...document.querySelectorAll('.list-row')];
      const secret =
        rows.find(r => r.textContent.includes('OpenAI API')) ||
        rows.find(r => r.querySelector('.kind-ico.secret')) ||
        rows[0];
      if (secret) secret.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
      return rows.length;
    })()`,
    true,
  );
  await new Promise((r) => setTimeout(r, 800));
  const isCred = await main.webContents.executeJavaScript(
    `!!document.querySelector('.secret-block')`, true,
  );
  const usageState = await main.webContents.executeJavaScript(
    `(() => ({
      hasBlock: !!document.querySelector('.usage-block'),
      names: [...document.querySelectorAll('.usage-block .usage-name')].map(n => n.textContent),
    }))()`,
    true,
  );
  if (!isCred || !usageState.hasBlock || usageState.names.length < 3) {
    errors.push(`凭证使用方区块缺失：详情=${isCred} 区块=${usageState.hasBlock} 使用方=${JSON.stringify(usageState.names)}`);
  }
  console.log(`  （凭证详情区块：${isCred}，使用方：${usageState.names.join('、')}）`);
  await shoot(main, '06e-凭证详情面板');

  // 5.8a 使用方登记：新增后应出现在列表中，解除后应消失且不影响凭证本身
  {
    const testName = '临时集成测试';
    await main.webContents.executeJavaScript(
      `(() => {
        const input = document.querySelector('.usage-add input');
        if (!input) return false;
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(input, ${JSON.stringify(testName)});
        input.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      })()`,
      true,
    );
    await new Promise((r) => setTimeout(r, 120));
    await main.webContents.executeJavaScript(
      `(() => {
        const input = document.querySelector('.usage-add input');
        input?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        return !!input;
      })()`,
      true,
    );
    await new Promise((r) => setTimeout(r, 1100));
    const added = await main.webContents.executeJavaScript(
      `[...document.querySelectorAll('.usage-block .usage-name')].some(n => n.textContent === ${JSON.stringify(testName)})`,
      true,
    );
    await main.webContents.executeJavaScript(
      `(() => {
        const chip = [...document.querySelectorAll('.usage-chip')]
          .find(n => n.textContent.includes(${JSON.stringify(testName)}));
        chip?.querySelector('.usage-remove')?.click();
        return !!chip;
      })()`,
      true,
    );
    await new Promise((r) => setTimeout(r, 1100));
    const removed = await main.webContents.executeJavaScript(
      `[...document.querySelectorAll('.usage-block .usage-name')].every(n => n.textContent !== ${JSON.stringify(testName)})`,
      true,
    );
    if (!added || !removed) errors.push(`使用方新增/解除流程失败：新增=${added} 解除=${removed}`);
    console.log(`  （使用方新增：${added}，解除：${removed}）`);
  }

  // 5.8b 详情页补录 API Key：有登录密码也不应挡住编辑入口
  {
    const clicked = await main.webContents.executeJavaScript(
      `(() => {
        const rows = [...document.querySelectorAll('.list-row')];
        const target = rows.find(r => r.textContent.includes('阿里云百炼'));
        if (target) target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
        return !!target;
      })()`,
      true,
    );
    await new Promise((r) => setTimeout(r, 700));
    const state = await main.webContents.executeJavaScript(
      `(() => {
        const block = document.querySelector('.secret-block');
        const btn = [...(block?.querySelectorAll('button') || [])]
          .find(b => b.textContent.includes('补录 API Key'));
        return {
          hasPassword: block?.textContent.includes('登录密码') || false,
          hasSupplement: !!btn,
        };
      })()`,
      true,
    );
    if (!clicked || !state.hasPassword || !state.hasSupplement) {
      errors.push(`补录入口缺失：选中=${clicked} 密码=${state.hasPassword} 补录=${state.hasSupplement}`);
    }
    await main.webContents.executeJavaScript(
      `(() => {
        const block = document.querySelector('.secret-block');
        const btn = [...(block?.querySelectorAll('button') || [])]
          .find(b => b.textContent.includes('补录 API Key'));
        if (btn) btn.click();
      })()`,
      true,
    );
    await new Promise((r) => setTimeout(r, 700));
    const editorTitle = await main.webContents.executeJavaScript(
      `document.querySelector('.modal .m-head')?.textContent || ''`,
      true,
    );
    if (!editorTitle.includes('编辑')) errors.push(`补录按钮未打开凭证编辑器：${editorTitle}`);
    console.log(`  （补录入口：${state.hasSupplement}，编辑弹窗：${editorTitle.trim()}）`);
    await shoot(main, '06e2-补录APIKey');
    await main.webContents.executeJavaScript(
      `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`,
      true,
    );
    await new Promise((r) => setTimeout(r, 500));
  }

  // 5.9 服务商选择面板
  {
    const box = await main.webContents.executeJavaScript(
      `(() => {
        const a = document.querySelector('.side-add');
        if (!a) return null;
        const r = a.getBoundingClientRect();
        return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
      })()`,
      true,
    );
    if (box) {
      await main.webContents.sendInputEvent({ type: 'mouseMove', x: box.x, y: box.y });
      await main.webContents.sendInputEvent({ type: 'mouseDown', x: box.x, y: box.y, button: 'left', clickCount: 1 });
      await main.webContents.sendInputEvent({ type: 'mouseUp', x: box.x, y: box.y, button: 'left', clickCount: 1 });
    } else {
      console.log('  （未找到「添加凭证」按钮）');
    }
  }
  await new Promise((r) => setTimeout(r, 1100));
  const picker = await main.webContents.executeJavaScript(
    `!!document.querySelector('.preset-grid')`, true,
  );
  console.log(`  （服务商面板是否渲染：${picker}）`);
  await shoot(main, '06f-服务商预设');
  await main.webContents.executeJavaScript(
    `window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))`, true,
  );
  await new Promise((r) => setTimeout(r, 400));

  // 6g. 命令面板（Ctrl+P）
  await main.webContents.executeJavaScript(
    `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', code: 'KeyP', keyCode: 80, ctrlKey: true, bubbles: true, cancelable: true }))`,
    true,
  );
  await new Promise((r) => setTimeout(r, 900));
  {
    const has = await main.webContents.executeJavaScript(`!!document.querySelector('.cp')`, true);
    console.log(`  （命令面板是否渲染：${has}）`);
    if (has) {
      const groups = await main.webContents.executeJavaScript(
        `[...document.querySelectorAll('.cp-group-title')].map(e => e.textContent).join(' / ')`,
        true,
      );
      const total = await main.webContents.executeJavaScript(
        `document.querySelectorAll('.cp-item').length`,
        true,
      );
      console.log(`  （命令分组：${groups}）`);
      console.log(`  （命令条数：${total}）`);
    }
    await shoot(main, '06g-命令面板');

    // 搜索态：用原生 setter 写入中文，绕开受控组件的值劫持
    await main.webContents.executeJavaScript(
      `(() => {
        const input = document.querySelector('.cp-input');
        if (!input) return;
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setter.call(input, '到期');
        input.dispatchEvent(new Event('input', { bubbles: true }));
      })()`,
      true,
    );
    await new Promise((r) => setTimeout(r, 600));
    const hits = await main.webContents.executeJavaScript(
      `document.querySelectorAll('.cp-item').length`,
      true,
    );
    console.log(`  （搜索「到期」命中 ${hits} 条）`);
    await shoot(main, '06h-命令面板-搜索');

    await main.webContents.executeJavaScript(
      `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`,
      true,
    );
  }
  await new Promise((r) => setTimeout(r, 500));

  // 6i. 密钥生成器
  await main.webContents.executeJavaScript(`document.querySelector('.side-add')?.click()`, true);
  await new Promise((r) => setTimeout(r, 900));
  {
    const box = await main.webContents.executeJavaScript(
      `(() => {
        const cards = [...document.querySelectorAll('.preset-card')];
        const t = cards.find(c => c.textContent.includes('OpenAI')) || cards[0];
        if (!t) return null;
        const r = t.getBoundingClientRect();
        return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
      })()`,
      true,
    );
    if (box) {
      await main.webContents.sendInputEvent({ type: 'mouseMove', x: box.x, y: box.y });
      await main.webContents.sendInputEvent({ type: 'mouseDown', x: box.x, y: box.y, button: 'left', clickCount: 1 });
      await main.webContents.sendInputEvent({ type: 'mouseUp', x: box.x, y: box.y, button: 'left', clickCount: 1 });
    }
    await new Promise((r) => setTimeout(r, 800));

    const gbox = await main.webContents.executeJavaScript(
      `(() => {
        const btns = [...document.querySelectorAll('button[title]')];
        const t = btns.find(x => (x.getAttribute('title') || '').includes('生成器'));
        if (!t) return null;
        const r = t.getBoundingClientRect();
        return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
      })()`,
      true,
    );
    if (gbox) {
      await main.webContents.sendInputEvent({ type: 'mouseMove', x: gbox.x, y: gbox.y });
      await main.webContents.sendInputEvent({ type: 'mouseDown', x: gbox.x, y: gbox.y, button: 'left', clickCount: 1 });
      await main.webContents.sendInputEvent({ type: 'mouseUp', x: gbox.x, y: gbox.y, button: 'left', clickCount: 1 });
    } else {
      console.log('  （未找到生成器按钮）');
    }
    await new Promise((r) => setTimeout(r, 900));
    const hasGen = await main.webContents.executeJavaScript(`!!document.querySelector('.gen-out')`, true);
    console.log(`  （生成器是否渲染：${hasGen}）`);
    await shoot(main, '06i-密钥生成器');
  }

  // 6j. 批量录入账号（先关掉上一步可能残留的弹窗，再走侧栏次级按钮）
  {
    // 06i 结束时生成器对话框仍开着，遮罩会拦截点击——先 Escape 两连关
    await main.webContents.executeJavaScript(
      `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`, true,
    );
    await new Promise((r) => setTimeout(r, 450));
    await main.webContents.executeJavaScript(
      `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`, true,
    );
    await new Promise((r) => setTimeout(r, 450));
    const closed = await main.webContents.executeJavaScript(
      `!document.querySelector('.gen-out') && !document.querySelector('.preset-grid') && !document.querySelector('.dlg')`, true,
    );
    console.log(`  （弹窗是否全部关闭：${closed}）`);
    const box = await main.webContents.executeJavaScript(
      `(() => {
        const b = document.querySelector('.side-add.alt');
        if (!b) return null;
        const r = b.getBoundingClientRect();
        return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
      })()`, true);
    if (box) {
      await main.webContents.sendInputEvent({ type: 'mouseMove', x: box.x, y: box.y });
      await main.webContents.sendInputEvent({ type: 'mouseDown', x: box.x, y: box.y, button: 'left', clickCount: 1 });
      await main.webContents.sendInputEvent({ type: 'mouseUp', x: box.x, y: box.y, button: 'left', clickCount: 1 });
    } else {
      console.log('  （未找到批量录入按钮）');
    }
    await new Promise((r) => setTimeout(r, 1000));
    // 注意：背景的详情面板也有 .textarea，必须限定在弹窗容器内取，否则灌错输入框
    await main.webContents.executeJavaScript(
      `(() => {
        const ta = document.querySelectorAll('.modal textarea.textarea');
        if (ta[0]) {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
          setter.call(ta[0], 'user1@example.com    mypassword1.    sk-0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef    300\\nuser2@example.com    mypassword1.    sk-31dabe6d49a4036943ab6022476fb9fa4e421c230263e0938c0d2c6ab1032682    300\\nrapidtrial----8urxhIAVnmK1s----QPHWF37377PMF6PL----31元\\ndryalloy----yYzSrpzLjwK1s----O2Q2T2QPC3YZF7SJ');
          ta[0].dispatchEvent(new Event('input', { bubbles: true }));
        }
        if (ta[1]) {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
          setter.call(ta[1], 'rapidtrial对应的AgentRouter还有31元\\nstunningtoo对应的AgentRouter还有9元\\ndryalloy对应的AgentRouter还有24元\\n2079255138@qq.com对应的AgentRouter还有24元');
          ta[1].dispatchEvent(new Event('input', { bubbles: true }));
        }
        return ta.length;
      })()`, true);
    await new Promise((r) => setTimeout(r, 900));
    const has = await main.webContents.executeJavaScript(`!!document.querySelector('.batch-preview')`, true);
    const rows = await main.webContents.executeJavaScript(`document.querySelectorAll('.batch-row').length - 1`, true);
    console.log(`  （批量面板渲染：${has}，解析出 ${rows} 条）`);
    await shoot(main, '06j-批量录入账号');
    await main.webContents.executeJavaScript(
      `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`, true);
    await new Promise((r) => setTimeout(r, 500));
  }

  // 6k. 2FA 动态验证码卡片：选中 AgentRouter 凭证，点击「生成验证码」
  {
    await main.webContents.executeJavaScript(
      `(() => {
        const items = [...document.querySelectorAll('.side-item')];
        const target = items.find(i => i.textContent.includes('全部凭证'));
        if (target) target.click();
      })()`,
      true,
    );
    await new Promise((r) => setTimeout(r, 800));
    await main.webContents.executeJavaScript(
      `(() => {
        const rows = [...document.querySelectorAll('.list-row')];
        const target = rows.find(r => r.textContent.includes('AgentRouter')) || rows[0];
        if (target) target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
        return !!target;
      })()`,
      true,
    );
    await new Promise((r) => setTimeout(r, 800));
    // 点击 TOTP 卡片上的「生成验证码」（lazy 解密后显示 6 位码 + 倒计时环）
    await main.webContents.executeJavaScript(
      `(() => {
        const btn = document.querySelector('.totp-card.idle button');
        if (btn) btn.click();
        return !!btn;
      })()`,
      true,
    );
    await new Promise((r) => setTimeout(r, 1200));
    const code = await main.webContents.executeJavaScript(
      `document.querySelector('.totp-code')?.textContent || ''`, true,
    );
    const okCode = /^\d{6}$/.test(code.trim());
    console.log(`  （TOTP 动态码渲染：${okCode ? code.trim() : '失败 ' + code}）`);
    await shoot(main, '06k-2fa动态验证码');
  }

  // 6. 快速添加窗口
  const quick = makeWindow({ width: 640, height: 480, frame: false });
  await open(quick, 'quick.html', 'light');
  // 用序号定位输入框，避免依赖 placeholder 文案（文案调整会导致选择器失效）
  await quick.webContents.executeJavaScript(
    `(() => {
      const setVal = (el, v) => {
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      };
      const inputs = [...document.querySelectorAll('.q-body input')];
      const areas = [...document.querySelectorAll('.q-body textarea')];
      if (inputs[0]) setVal(inputs[0], 'https://cn.vuejs.org/guide/introduction.html');
      if (inputs[1]) setVal(inputs[1], 'Vue 3 快速上手（自动抓取标题）');
      if (inputs[3]) setVal(inputs[3], '前端开发');
      if (inputs[4]) setVal(inputs[4], 'Vue 框架 必读');
      if (areas[0]) setVal(areas[0], '渐进式 JavaScript 框架，Composition API 详解。');
      const cb = document.querySelector('.checkbox input');
      if (cb && !cb.checked) cb.click();
      return { inputs: inputs.length, areas: areas.length };
    })()`,
    true,
  ).then((r) => console.log(`  （快速添加窗口：${r.inputs} 个输入框 / ${r.areas} 个文本域）`));
  await new Promise((r) => setTimeout(r, 1000));
  await shoot(quick, '07-快速添加窗口');

  // 7. 设置窗口 — 四个页签
  const st = makeWindow({ width: 900, height: 720 });
  await open(st, 'settings.html', 'light');
  await shoot(st, '08-设置-常规');

  await clickNav(st, '快捷键');
  await shoot(st, '09-设置-快捷键');

  await clickNav(st, '自定义字段');
  await shoot(st, '10-设置-自定义字段');

  await clickNav(st, '数据管理');
  await shoot(st, '11-设置-数据管理');

  const realErrors = errors.filter((e) => !/Autofill|devtools|Request Autofill/i.test(e));
  console.log('\n--- 页面 JS 错误 ---');
  if (realErrors.length === 0) console.log('  无');
  else realErrors.slice(0, 12).forEach((e) => console.log('  ⚠ ' + e));

  console.log(`\n截图目录: ${outDir}`);
  // 让计数跟着实际拍摄结果走，避免以后加截图又忘了改这个数字
  console.log(`共 ${shots.size} 张截图`);
  app.exit(realErrors.length ? 1 : 0);
}

// 无 GPU 环境（CI / 服务器 / 容器）下渲染需软件光栅化
if (scale !== 1) app.commandLine.appendSwitch('force-device-scale-factor', String(scale));
app.disableHardwareAcceleration();


app.whenReady().then(() => {
  main().catch((e) => {
    console.error('截图测试失败:', e);
    app.exit(1);
  });
});
