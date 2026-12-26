/**
 * 截图测试专用假 preload。
 *
 * 作用：在页面脚本执行前，向渲染进程注入一个纯内存版的 window.vault，
 * 使 UI 能在不启动真实主进程、不读写用户数据的情况下渲染出真实内容。
 *
 * 数据来源：process.env.RV_SHOT_DATA 指向的 JSON 文件（由 screenshot.cjs 写入）。
 * 仅供 scripts/screenshot.cjs 使用，不参与正式构建。
 */
const fs = require('fs');
// 服务商预设（截图用精简版，字段与真实 PROVIDER_PRESETS 对齐）
const PRESETS = [
  { id: 'openai', name: 'OpenAI', category: 'ai', color: '#10a37f', short: 'OA', website: 'https://platform.openai.com', consoleUrl: 'https://platform.openai.com/api-keys', billingUrl: 'https://platform.openai.com/settings/organization/billing/overview', keyPrefix: 'sk-', currency: 'USD', planHints: ['Pay-as-you-go', 'Plus $20/月', 'Pro $200/月'], defaultTags: ['OpenAI', 'AI'], hasBalance: true, note: 'ChatGPT 订阅与 API 平台是两套账单' },
  { id: 'anthropic', name: 'Anthropic (Claude)', category: 'ai', color: '#d97757', short: 'CL', website: 'https://console.anthropic.com', consoleUrl: 'https://console.anthropic.com/settings/keys', keyPrefix: 'sk-ant-', currency: 'USD', planHints: ['Free', 'Pro $20/月', 'Max $100/月'], defaultTags: ['Claude', 'AI'], hasBalance: true, note: 'Codex / Claude Code 用的是 API Key' },
  { id: 'deepseek', name: 'DeepSeek', category: 'ai', color: '#4d6bfe', short: 'DS', website: 'https://platform.deepseek.com', consoleUrl: 'https://platform.deepseek.com/api_keys', keyPrefix: 'sk-', currency: 'CNY', planHints: ['按量计费'], defaultTags: ['DeepSeek', 'AI'], hasBalance: true, note: '国内直连，按 CNY 计费' },
  { id: 'claude-pro', name: 'Claude Pro / Max', category: 'ai', color: '#d97757', short: 'CP', website: 'https://claude.ai', consoleUrl: 'https://console.anthropic.com/settings/keys', billingUrl: 'https://claude.ai/settings/billing', currency: 'USD', planHints: ['Pro $20/月', 'Max 5× $100/月', 'Max 20× $200/月'], defaultTags: ['Claude', 'AI'], hasBalance: true, note: '订阅账号与 API Key 分开记录' },
  { id: 'chatgpt', name: 'ChatGPT Plus', category: 'ai', color: '#10a37f', short: 'GP', website: 'https://chat.openai.com', currency: 'USD', planHints: ['Plus $20/月', 'Pro $200/月'], defaultTags: ['ChatGPT', 'AI'], hasBalance: true, note: '订阅与 API 分开计费' },
  { id: 'moonshot', name: 'Moonshot (Kimi)', category: 'ai', color: '#1f1f1f', short: 'KM', website: 'https://platform.moonshot.cn', consoleUrl: 'https://platform.moonshot.cn/console/api-keys', keyPrefix: 'sk-', currency: 'CNY', planHints: ['moonshot-v1-8k', '按量计费'], defaultTags: ['Kimi', 'AI'], hasBalance: true },
  { id: 'zhipu', name: '智谱 AI (GLM)', category: 'ai', color: '#3859ff', short: 'GL', website: 'https://open.bigmodel.cn', consoleUrl: 'https://open.bigmodel.cn/usercenter/apikeys', currency: 'CNY', planHints: ['GLM-4 免费', '按量计费'], defaultTags: ['智谱', 'GLM', 'AI'], hasBalance: true },
  { id: 'dashscope', name: '阿里云百炼 (通义)', category: 'ai', color: '#ff6a00', short: 'DQ', website: 'https://bailian.console.aliyun.com', consoleUrl: 'https://bailian.console.aliyun.com/?apiKey=1', keyPrefix: 'sk-', currency: 'CNY', planHints: ['qwen-plus', 'qwen-max', '按量计费'], defaultTags: ['阿里云', '通义', 'AI'], hasBalance: true },
  { id: 'siliconflow', name: '硅基流动 SiliconFlow', category: 'ai', color: '#6d28d9', short: 'SF', website: 'https://siliconflow.cn', consoleUrl: 'https://cloud.siliconflow.cn/account/ak', keyPrefix: 'sk-', currency: 'CNY', planHints: ['按量计费'], defaultTags: ['硅基流动', 'AI'], hasBalance: true, note: '一个 Key 可调多家开源模型' },
  { id: 'openrouter', name: 'OpenRouter', category: 'ai', color: '#6467f2', short: 'OR', website: 'https://openrouter.ai', consoleUrl: 'https://openrouter.ai/keys', keyPrefix: 'sk-or-', currency: 'USD', planHints: ['按量计费'], defaultTags: ['OpenRouter', 'AI'], hasBalance: true },
  { id: 'gemini', name: 'Google Gemini', category: 'ai', color: '#4285f4', short: 'GM', website: 'https://aistudio.google.com', consoleUrl: 'https://aistudio.google.com/app/apikey', currency: 'USD', planHints: ['Free'], defaultTags: ['Gemini', 'AI'], hasBalance: true },
  { id: 'aliyun', name: '阿里云', category: 'cloud', color: '#ff6a00', short: '阿里', website: 'https://ram.console.aliyun.com', consoleUrl: 'https://ram.console.aliyun.com/manage/ak', currency: 'CNY', defaultTags: ['阿里云'], hasBalance: true },
  { id: 'tencent', name: '腾讯云', category: 'cloud', color: '#0052d9', short: '腾讯', website: 'https://console.cloud.tencent.com/cam', consoleUrl: 'https://console.cloud.tencent.com/cam/capi', currency: 'CNY', defaultTags: ['腾讯云'], hasBalance: true },
  { id: 'aws', name: 'AWS', category: 'cloud', color: '#ff9900', short: 'AWS', website: 'https://console.aws.amazon.com', consoleUrl: 'https://console.aws.amazon.com/iam/home#/security_credentials', keyPrefix: 'AKIA', currency: 'USD', defaultTags: ['AWS'], hasBalance: true },
  { id: 'cloudflare', name: 'Cloudflare', category: 'cloud', color: '#f38020', short: 'CF', website: 'https://dash.cloudflare.com/profile/api-tokens', consoleUrl: 'https://dash.cloudflare.com/profile/api-tokens', currency: 'USD', planHints: ['Free', 'Pro $20/月'], defaultTags: ['Cloudflare'], hasBalance: true },
  { id: 'vercel', name: 'Vercel', category: 'dev', color: '#000000', short: 'VC', website: 'https://vercel.com/dashboard', consoleUrl: 'https://vercel.com/account/tokens', currency: 'USD', planHints: ['Hobby 免费', 'Pro $20/月'], defaultTags: ['Vercel'], hasBalance: true },
  { id: 'github', name: 'GitHub', category: 'dev', color: '#24292f', short: 'GH', website: 'https://github.com/settings/tokens', consoleUrl: 'https://github.com/settings/tokens', currency: 'USD', planHints: ['Free', 'Team $4/用户/月'], defaultTags: ['GitHub'], hasBalance: true, note: '区分 PAT 与 Copilot 订阅' },
  { id: 'supabase', name: 'Supabase', category: 'dev', color: '#3ecf8e', short: 'SB', website: 'https://supabase.com/dashboard/account/api-tokens', consoleUrl: 'https://supabase.com/dashboard/account/api-tokens', keyPrefix: 'sbp_', currency: 'USD', planHints: ['Free', 'Pro $25/月'], defaultTags: ['Supabase'], hasBalance: true },
  { id: 'jetbrains', name: 'JetBrains', category: 'dev', color: '#000000', short: 'JB', website: 'https://account.jetbrains.com/my-subscription', consoleUrl: 'https://account.jetbrains.com/my-subscription', currency: 'USD', planHints: ['Community 免费', 'All Products Pack $19/月', '学生免费'], defaultTags: ['JetBrains'], hasBalance: true },
  { id: 'figma', name: 'Figma', category: 'design', color: '#f24e1e', short: 'FG', website: 'https://www.figma.com/settings', consoleUrl: 'https://www.figma.com/settings', currency: 'USD', planHints: ['Starter 免费', 'Professional $15/月'], defaultTags: ['Figma'], hasBalance: true },
  { id: 'notion', name: 'Notion', category: 'office', color: '#000000', short: 'NO', website: 'https://www.notion.so/my-integrations', consoleUrl: 'https://www.notion.so/my-integrations', keyPrefix: 'ntn_', currency: 'USD', planHints: ['Free', 'Plus $10/月'], defaultTags: ['Notion'], hasBalance: true },
  { id: 'netease', name: '网易云音乐', category: 'office', color: '#c20c0c', short: '163', website: 'https://music.163.com', currency: 'CNY', planHints: ['黑胶 VIP ¥15/月', '黑胶 VIP ¥88/年'], defaultTags: ['网易云'], hasBalance: true },
  { id: 'bilibili', name: '哔哩哔哩', category: 'office', color: '#fb7299', short: 'B', website: 'https://account.bilibili.com', currency: 'CNY', planHints: ['大会员 ¥25/月', '大会员 ¥198/年'], defaultTags: ['B站'], hasBalance: true },
  { id: 'custom', name: '其他 / 自定义', category: 'other', color: '#64748b', short: '★', currency: 'CNY', defaultTags: [], hasBalance: true, note: '数据库、Redis、内部系统等' },
];
const os = require('os');
const path = require('path');

// 数据文件路径：优先取命令行参数（主进程通过 additionalArguments 传入），
// 其次取环境变量。两者都拿不到时回退到截图脚本写入的固定路径。
const shotArg = process.argv.find((a) => a && a.startsWith('--rv-shot-data='));
const dataFile =
  (shotArg && shotArg.slice('--rv-shot-data='.length)) ||
  process.env.RV_SHOT_DATA ||
  (fs.existsSync(path.join(os.tmpdir(), 'rv-shot-data.json'))
    ? path.join(os.tmpdir(), 'rv-shot-data.json')
    : '');

const db =
  dataFile && fs.existsSync(dataFile)
    ? JSON.parse(fs.readFileSync(dataFile, 'utf8'))
    : { resources: [], savedFilters: [], settings: {}, categories: [], tags: [] };

function buildStats() {
  const rs = db.resources || [];
  const cm = {};
  const tm = {};
  for (const r of rs) {
    if (r.category) cm[r.category] = (cm[r.category] || 0) + 1;
    for (const t of r.tags || []) tm[t] = (tm[t] || 0) + 1;
  }
  const dayStart = new Date();
  dayStart.setHours(0, 0, 0, 0);
  const cmp = (a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-Hans-CN');
  return {
    total: rs.length,
    favorite: rs.filter((r) => r.favorite).length,
    links: rs.filter((r) => r.kind === 'link').length,
    files: rs.filter((r) => r.kind === 'file').length,
    notes: rs.filter((r) => r.kind === 'note').length,
    secrets: rs.filter((r) => r.kind === 'secret').length,
    expiringSoon: rs.filter((r) => {
      const e = r.credential && r.credential.expiresAt;
      return e && e <= Date.now() + 30 * 86400000;
    }).length,
    lowBalance: rs.filter((r) => {
      const b = r.credential && r.credential.balance;
      return typeof b === 'number' && b <= 10;
    }).length,
    categories: Object.entries(cm).map(([name, count]) => ({ name, count })).sort(cmp),
    tags: Object.entries(tm).map(([name, count]) => ({ name, count })).sort(cmp),
    addedToday: rs.filter((r) => r.createdAt >= dayStart.getTime()).length,
    addedLast7Days: rs.filter((r) => r.createdAt >= dayStart.getTime() - 6 * 86400000).length,
    storageBytes: 18432,
  };
}

/** 与主进程 repository.ts 一致的筛选逻辑（截图只需正确渲染，不追求完整边界） */
function match(r, q) {
  q = q || {};
  if (q.text) {
    const t = String(q.text).toLowerCase();
    const hay = [r.title, r.description, r.notes, r.url, r.filePath, r.category, ...(r.tags || [])]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    if (!hay.includes(t)) return false;
  }
  if (q.categories && q.categories.length && !q.categories.includes(r.category)) return false;
  if (q.tags && q.tags.length) {
    if (q.tagMode === 'all') {
      if (!q.tags.every((t) => (r.tags || []).includes(t))) return false;
    } else if (!(r.tags || []).some((t) => q.tags.includes(t))) return false;
  }
  if (q.favorite !== undefined && r.favorite !== q.favorite) return false;
  if (q.kind && r.kind !== q.kind) return false;
  if (q.kinds && q.kinds.length && !q.kinds.includes(r.kind)) return false;
  const field = q.dateField || 'createdAt';
  const valOf = field === 'expiresAt' ? (r.credential && r.credential.expiresAt) || 0 : r[field];
  if (q.from && valOf < q.from) return false;
  if (q.to && valOf > q.to) return false;
  if (q.expiringWithinDays !== undefined) {
    const e = r.credential && r.credential.expiresAt;
    if (!e || e > Date.now() + q.expiringWithinDays * 86400000) return false;
  }
  if (q.balanceBelow !== undefined) {
    const b = r.credential && r.credential.balance;
    if (typeof b !== 'number' || b > q.balanceBelow) return false;
  }
  if (q.missingSecret) {
    if (r.kind !== 'secret') return false;
    if (r.secret && (r.secret.cipherValue || r.secret.cipherPassword)) return false;
  }
  return true;
}

function list(query) {
  const q = query || {};
  let rs = (db.resources || []).filter((r) => match(r, q));
  const sortBy = q.sortBy || 'updatedAt';
  const dir = (q.sortOrder || 'desc') === 'asc' ? 1 : -1;
  rs = rs.slice().sort((a, b) => {
    let v = 0;
    if (sortBy === 'title') v = a.title.localeCompare(b.title, 'zh-Hans-CN');
    else if (sortBy === 'category') v = (a.category || '').localeCompare(b.category || '', 'zh-Hans-CN');
    else if (sortBy === 'createdAt') v = a.createdAt - b.createdAt;
    else if (sortBy === 'expiresAt') {
      const ea = (a.credential && a.credential.expiresAt) || Number.MAX_SAFE_INTEGER;
      const eb = (b.credential && b.credential.expiresAt) || Number.MAX_SAFE_INTEGER;
      v = ea - eb;
    } else if (sortBy === 'balance') {
      const ba = (a.credential && a.credential.balance) || -1;
      const bb = (b.credential && b.credential.balance) || -1;
      v = ba - bb;
    } else v = a.updatedAt - b.updatedAt;
    if (v === 0) v = b.updatedAt - a.updatedAt;
    return v * dir;
  });
  if (q.limit && q.limit > 0) rs = rs.slice(0, q.limit);
  return rs;
}

const noop = () => Promise.resolve();
const notImplemented = () => Promise.resolve({ ok: false, canceled: true });
const dataChangedListeners = new Set();
const emitDataChanged = () => {
  for (const listener of dataChangedListeners) {
    try {
      listener();
    } catch {
      // 截图脚本中单个监听器异常不应影响其他界面刷新
    }
  }
};

const api = {
  listResources: (q) => Promise.resolve(list(q)),
  getResource: (id) => Promise.resolve((db.resources || []).find((r) => r.id === id) || null),
  createResource: notImplemented,
  updateResource: (id, patch) => {
    const resources = db.resources || [];
    const index = resources.findIndex((r) => r.id === id);
    if (index < 0) return Promise.resolve(null);
    const current = resources[index];
    const credential = Object.prototype.hasOwnProperty.call(patch || {}, 'credential')
      ? { ...(current.credential || {}), ...(patch.credential || {}) }
      : current.credential;
    const next = { ...current, ...(patch || {}), id, updatedAt: Date.now() };
    if (credential) next.credential = credential;
    else delete next.credential;
    resources[index] = next;
    emitDataChanged();
    return Promise.resolve(next);
  },
  deleteResources: () => Promise.resolve({ ok: true, affected: 0 }),
  batchUpdate: () => Promise.resolve({ ok: true, affected: 0 }),
  getStats: () => Promise.resolve(buildStats()),
  exportSelected: notImplemented,
  fetchMeta: () => Promise.resolve({ url: '', title: '', ok: false, error: '截图测试环境不联网' }),

  // ---- 凭证与订阅 ----
  revealSecret: (id) => {
    const rr = (db.resources || []).find((x) => x.id === id);
    if (rr && rr.secret && rr.secret.totpDemo) {
      return Promise.resolve({
        totpSecret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',
        secretValue: rr.secret.cipherValue ? 'sk-demo-xxxxxxxxxxxx' : undefined,
        available: true,
        failedFields: [],
      });
    }
    const r = (db.resources || []).find((x) => x.id === id);
    if (!r || !r.secret) return Promise.resolve({ available: false, failedFields: [] });
    const tail = String(r.secret.mask || '').slice(-4);
    return Promise.resolve({
      secretValue: r.secret.cipherValue ? `sk-demo-xxxxxxxxxxxx${tail}` : undefined,
      password: r.secret.cipherPassword ? 'demo-password-8chars' : undefined,
      available: Boolean(r.secret.cipherValue),
      failedFields: [],
    });
  },
  updateSecret: (id) =>
    Promise.resolve((db.resources || []).find((x) => x.id === id) || null),
  getDashboard: () => {
    const rs = (db.resources || []).filter((r) => r.kind === 'secret');
    const now = Date.now();
    const DAY = 86400000;
    const mk = (r) => {
      const c = r.credential || {};
      return {
        id: r.id,
        title: r.title,
        provider: c.provider,
        daysLeft: c.expiresAt ? Math.ceil((c.expiresAt - now) / DAY) : undefined,
        expiresAt: c.expiresAt,
        balance: c.balance,
        currency: c.currency,
        autoRenew: c.autoRenew,
        renewUrl: c.renewUrl,
      };
    };
    const withExp = rs.filter((r) => r.credential && r.credential.expiresAt);
    const byDays = (a, b) => (a.daysLeft ?? 1e9) - (b.daysLeft ?? 1e9);
    const levelOf = (d) =>
      d < 0 ? 'expired' : d <= 7 ? 'critical' : d <= 30 ? 'warning' : 'ok';
    const timeline = withExp
      .map((r) => {
        const a = mk(r);
        return { ...a, level: levelOf(a.daysLeft ?? 9999) };
      })
      .sort((a, b) => (a.expiresAt ?? 0) - (b.expiresAt ?? 0));
    const balanceMap = {};
    for (const r of rs) {
      const c = r.credential || {};
      if (typeof c.balance === 'number') {
        const cur = (c.currency || 'CNY').toUpperCase();
        balanceMap[cur] = Math.round(((balanceMap[cur] || 0) + c.balance) * 100) / 100;
      }
    }
    return Promise.resolve({
      total: rs.length,
      withSecret: rs.filter((r) => r.secret && r.secret.cipherValue).length,
      missingSecret: rs.filter((r) => !r.secret || !r.secret.cipherValue).length,
      expired: withExp
        .filter((r) => r.credential.expiresAt < now)
        .map((r) => ({ ...mk(r), level: 'expired' }))
        .sort(byDays),
      critical: withExp
        .filter((r) => {
          const d = (r.credential.expiresAt - now) / DAY;
          return d >= 0 && d <= 7;
        })
        .map((r) => ({ ...mk(r), level: 'critical' }))
        .sort(byDays),
      warning: withExp
        .filter((r) => {
          const d = (r.credential.expiresAt - now) / DAY;
          return d > 7 && d <= 30;
        })
        .map((r) => ({ ...mk(r), level: 'warning' }))
        .sort(byDays),
      lowBalance: rs
        .filter((r) => {
          const b = r.credential && r.credential.balance;
          return typeof b === 'number' && b <= 10;
        })
        .map((r) => ({
          ...mk(r),
          level: r.credential.balance <= 0 ? 'expired' : 'warning',
        })),
      totalBalance: Object.entries(balanceMap).map(([currency, amount]) => ({
        currency,
        amount,
      })),
      monthlySpend: 145,
      yearlySpend: 1740,
      currency: 'CNY',
      timeline,
    });
  },
  getPresets: () => Promise.resolve(PRESETS),
  writeClipboard: () => Promise.resolve({ ok: true, clearIn: 30 }),
  clearClipboard: () => Promise.resolve(),

  renameCategory: () => Promise.resolve({ ok: true, affected: 0 }),
  deleteCategory: () => Promise.resolve({ ok: true, affected: 0 }),
  renameTag: () => Promise.resolve({ ok: true, affected: 0 }),
  deleteTag: () => Promise.resolve({ ok: true, affected: 0 }),
  listFilters: () => Promise.resolve(db.savedFilters || []),
  saveFilter: noop,
  deleteFilter: () => Promise.resolve({ ok: true, affected: 0 }),
  getSettings: () => Promise.resolve(db.settings || {}),
  setSettings: (p) => Promise.resolve({ ...(db.settings || {}), ...p }),
  pickAndPreviewImport: () => Promise.resolve(null),
  commitImport: () =>
    Promise.resolve({ inserted: 0, updated: 0, skipped: 0, categoriesCreated: [], tagsCreated: [], errors: [] }),
  exportAll: notImplemented,
  backupNow: () => Promise.resolve({ ok: true }),
  listBackups: () => Promise.resolve([]),
  restoreBackup: () => Promise.resolve({ ok: true, message: '' }),
  openPath: () => Promise.resolve(true),
  showItem: noop,
  openExternal: noop,
  reloadData: noop,
  quickAdd: noop,
  minimize: noop,
  maximize: () => Promise.resolve(false),
  close: noop,
  isMaximized: () => Promise.resolve(false),
  setTheme: noop,
  quit: noop,
  onQuickAdd: () => () => {},
  onDataChanged: (cb) => {
    dataChangedListeners.add(cb);
    return () => dataChangedListeners.delete(cb);
  },
  onThemeChanged: () => () => {},
  onToast: () => () => {},
  onClipboardCleared: () => () => {},
  onClipboardCleared: () => () => {},
  // 桌面集成能力：真实 preload 由主进程探测，这里给一份固定的「支持」结果，
  // 让设置页与顶栏的降级分支在截图里走「正常路径」
  getCapabilities: () =>
    Promise.resolve({
      platform: 'win32',
      mica: false,
      notifications: true,
      launchAtLogin: true,
      accentColor: null,
    }),
  testNotification: () => Promise.resolve({ ok: true, message: '截图测试：未真正发送通知' }),
  onFocusAlerts: () => () => {},
  platform: 'win32',
  // 与真实 preload 一致，动态读取当前 Electron 版本（写死过一次，升级后过期）
  version: process.versions.electron,
};

// contextBridge 是官方推荐的跨上下文暴露方式，渲染层读取 window.vault
const { contextBridge } = require('electron');

try {
  contextBridge.exposeInMainWorld('vault', api);
} catch (e) {
  // 回退：同上下文注入
  try {
    window.vault = api;
  } catch {
    console.error('[fake-preload] 注入失败:', e.message);
  }
}
