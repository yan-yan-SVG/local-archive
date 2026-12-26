import type { AppSettings, ResourceKind, SortField, SortOrder, VaultAPI } from '@shared/types';
import { bestForeground, normalizeAccent } from './lib/oklch';

declare global {
  interface Window {
    vault: VaultAPI;
  }
}

export const api = window.vault;

if (!api) {
  throw new Error('preload 未正确加载：window.vault 不存在');
}

/** 格式化时间：今天显示 HH:mm，今年显示 MM-DD HH:mm，否则完整日期 */
export function fmtTime(ts: number): string {
  if (!ts) return '';
  const d = new Date(ts);
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (d.getFullYear() === now.getFullYear()) {
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fmtDateTime(ts: number): string {
  if (!ts) return '-';
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function fmtBytes(n: number): string {
  if (!n) return '0 B';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

/** 相对时间描述 */
export function fmtRelative(ts: number): string {
  const diff = Date.now() - ts;
  const min = Math.floor(diff / 60000);
  if (min < 1) return '刚刚';
  if (min < 60) return `${min} 分钟前`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} 小时前`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d} 天前`;
  return fmtDateTime(ts).slice(0, 10);
}

/** 从文件名推断资源类型图标 */
export function extOf(p: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(p || '');
  return m ? m[1].toUpperCase() : '';
}

export function fileIcon(p: string): string {
  const e = extOf(p).toLowerCase();
  if (['pdf'].includes(e)) return 'PDF';
  if (['doc', 'docx'].includes(e)) return 'DOC';
  if (['xls', 'xlsx', 'csv'].includes(e)) return 'XLS';
  if (['ppt', 'pptx'].includes(e)) return 'PPT';
  if (['zip', 'rar', '7z'].includes(e)) return 'ZIP';
  if (['md', 'txt'].includes(e)) return 'TXT';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(e)) return 'IMG';
  if (['mp4', 'mkv', 'mov', 'avi'].includes(e)) return 'VID';
  if (['mp3', 'wav', 'flac'].includes(e)) return 'AUD';
  if (['py'].includes(e)) return 'PY';
  if (['js', 'ts', 'tsx', 'jsx'].includes(e)) return 'JS';
  if (['json'].includes(e)) return 'JSON';
  return extOf(p) || 'FILE';
}

/** 解析快捷键字符串为 Electron accelerator 校验用 */
export function isValidAccelerator(acc: string): boolean {
  if (!acc) return false;
  const keys = acc.split('+').map((s) => s.trim());
  if (keys.length < 2) return false;
  const mods = ['Control', 'Ctrl', 'Shift', 'Alt', 'Super', 'Meta', 'AltGr', 'CommandOrControl', 'CmdOrCtrl'];
  const modSet = new Set(keys.slice(0, -1).map((k) => mods.map((m) => m.toLowerCase()).includes(k.toLowerCase())));
  const last = keys[keys.length - 1].toUpperCase();
  const allowed = /^[A-Z0-9]$|^F\d{1,2}$|^(SPACE|TAB|INSERT|DELETE|HOME|END|PRIORTH|NEXTDOWN|UP|DOWN|LEFT|RIGHT|ESC)$|^(PLUS|MINUS)$/;
  return modSet.size === keys.length - 1 && allowed.test(last);
}

/** 将键盘事件格式化为 accelerator */
export function eventToAccelerator(e: KeyboardEvent): string | null {
  const parts: string[] = [];
  if (e.ctrlKey) parts.push('Control');
  if (e.shiftKey) parts.push('Shift');
  if (e.altKey) parts.push('Alt');
  if (e.metaKey) parts.push('Super');
  const key = e.key;
  const specials: Record<string, string> = {
    ArrowUp: 'Up',
    ArrowDown: 'Down',
    ArrowLeft: 'Left',
    ArrowRight: 'Right',
    ' ': 'Space',
    Escape: 'Esc',
    Enter: 'Enter',
    Tab: 'Tab',
    Backspace: 'Backspace',
    Delete: 'Delete',
    Insert: 'Insert',
    Home: 'Home',
    End: 'End',
  };
  const name = specials[key] ?? (key.length === 1 ? key.toUpperCase() : key);
  if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph'].includes(key)) return null;
  parts.push(name);
  return parts.join('+');
}

/** 判断是否为 mac 系统 */
export const isMac = api.platform === 'darwin';

/** 当前主题设置（system 时用于实时跟随系统切换） */
let currentTheme: AppSettings['theme'] = 'light';
let systemWatchBound = false;

/**
 * 主题应用。
 *
 * 注意 `system` 需要**实时**跟随：只在这一刻读一次 matchMedia 的话，
 * 用户在系统设置里切深浅色时，应用会一直停在旧主题直到重启。
 * 这里挂一个只绑一次的监听，系统主题一变就重新解析。
 */
export function applyTheme(theme: AppSettings['theme']): void {
  currentTheme = theme;
  const root = document.documentElement;
  if (theme === 'system') {
    const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    root.setAttribute('data-theme', dark ? 'dark' : 'light');
  } else {
    root.setAttribute('data-theme', theme);
  }
  if (!systemWatchBound) {
    systemWatchBound = true;
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (currentTheme !== 'system') return;
      applyTheme('system');
      // 深浅色变了，强调色的可读区间也跟着变（浅色要压暗、深色要提亮），
      // 这里必须重跑一次，否则系统切换后强调色会停在旧主题的档位上
      applyAccent(accentFollowEnabled);
    });
  }
}

/**
 * 应用外观设置合集：主题 + OLED 纯黑 + 窗口材质 + 系统强调色。
 * 其它入口（设置页、快速添加窗口）也用这个，避免同一个设置在不同窗口表现不一致。
 */
export function applyAppearance(s: {
  theme: AppSettings['theme'];
  oledBlack?: boolean;
  windowMaterial?: AppSettings['windowMaterial'];
  accentFollowSystem?: boolean;
}): void {
  applyTheme(s.theme);
  const root = document.documentElement;
  // OLED 与材质只在深色下有意义的，交给 CSS 用 [data-theme='dark'] 再筛一层，
  // 这样 theme='system' 时也能跟着系统切换自动生效
  root.toggleAttribute('data-oled', Boolean(s.oledBlack));
  root.setAttribute('data-material', s.windowMaterial === 'mica' ? 'mica' : 'none');
  applyAccent(Boolean(s.accentFollowSystem));
}

/** 系统强调色：异步取一次后缓存，之后同步应用 */
let systemAccent: string | null = null;

/** 预取系统强调色（启动时调一次即可） */
export async function primeSystemAccent(): Promise<void> {
  try {
    const caps = await api.getCapabilities();
    systemAccent = caps.accentColor;
  } catch {
    systemAccent = null;
  }
}

/** 强调色是否跟随系统（供系统深浅色切换时重算，见 applyTheme） */
let accentFollowEnabled = false;

/**
 * 把强调色写进 CSS 变量；关闭时移除内联覆盖，退回主题自带的强调色。
 *
 * 系统强调色的明度完全不可控：可能是亮黄 #fff100（直接用在按钮上几乎看不见），
 * 也可能深到接近黑色。所以先做两件与感知有关的事（见 lib/oklch.ts）：
 *  1) 按 OKLCH 的 L 通道归一化到当前主题的可读区间，色相保持不变；
 *  2) 用 APCA 而不是 WCAG 比值挑前景色 —— 浅色强调色上该用深字还是白字，
 *     两种尺子偶尔给出相反答案，以中文小字号的观感为准时 APCA 更可靠。
 */
export function applyAccent(enabled: boolean): void {
  accentFollowEnabled = enabled;
  const root = document.documentElement;
  if (!enabled || !systemAccent) {
    root.style.removeProperty('--accent');
    root.style.removeProperty('--accent-text');
    return;
  }
  const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  const accent = normalizeAccent(systemAccent, theme);
  root.style.setProperty('--accent', accent);
  root.style.setProperty('--accent-text', bestForeground(accent));
}

/** 动效强度：0=关闭 1=精简 2=完整 */
export function applyMotion(level: 0 | 1 | 2 = 2): void {
  document.documentElement.setAttribute('data-motion', String(level));
}

/** 简易防抖 */
export function debounce<T extends (...args: never[]) => void>(fn: T, ms: number): T {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return ((...args: Parameters<T>) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  }) as T;
}

/** 触发浏览器下载式复制（写剪贴板） */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** 唯一 key 生成 */
let seq = 0;
export function nextKey(): string {
  seq += 1;
  return `k${Date.now().toString(36)}${seq}`;
}

/** 空查询对象（显式标注类型，避免字面量收窄导致后续 setState 类型不兼容） */
export function emptyQuery(): Query {
  return {
    text: '',
    categories: [] as string[],
    tags: [] as string[],
    tagMode: 'any' as 'any' | 'all',
    favorite: undefined as boolean | undefined,
    kind: undefined as ResourceKind | undefined,
    kinds: undefined as ResourceKind[] | undefined,
    from: undefined as number | undefined,
    to: undefined as number | undefined,
    dateField: 'createdAt' as 'createdAt' | 'updatedAt' | 'expiresAt',
    sortBy: 'updatedAt' as SortField,
    sortOrder: 'desc' as SortOrder,
    expiringWithinDays: undefined as number | undefined,
    balanceBelow: undefined as number | undefined,
    missingSecret: undefined as boolean | undefined,
  };
}

export interface Query {
  text: string;
  categories: string[];
  tags: string[];
  tagMode: 'any' | 'all';
  favorite?: boolean;
  kind?: ResourceKind;
  kinds?: ResourceKind[];
  from?: number;
  to?: number;
  dateField: 'createdAt' | 'updatedAt' | 'expiresAt';
  sortBy: SortField;
  sortOrder: SortOrder;
  /** 仅看 N 天内到期的订阅 */
  expiringWithinDays?: number;
  balanceBelow?: number;
  missingSecret?: boolean;
}

// ============ 凭证 / 订阅相关工具 ============

/** 距离到期的天数，负数表示已过期；无到期时间返回 undefined */
export function daysLeft(expiresAt?: number): number | undefined {
  if (!expiresAt) return undefined;
  return Math.ceil((expiresAt - Date.now()) / 86400000);
}

/** 到期状态分级 */
export type ExpiryLevel = 'expired' | 'critical' | 'warning' | 'ok' | 'none';

export function expiryLevel(expiresAt?: number, warnDays = 30): ExpiryLevel {
  const d = daysLeft(expiresAt);
  if (d === undefined) return 'none';
  if (d < 0) return 'expired';
  if (d <= 7) return 'critical';
  if (d <= warnDays) return 'warning';
  return 'ok';
}

/** 到期人话描述 */
export function expiryText(expiresAt?: number): string {
  const d = daysLeft(expiresAt);
  if (d === undefined) return '未设置到期';
  if (d < 0) return `已过期 ${Math.abs(d)} 天`;
  if (d === 0) return '今天到期';
  if (d === 1) return '明天到期';
  if (d <= 30) return `${d} 天后到期`;
  if (d <= 365) return `${Math.round(d / 30)} 个月后到期`;
  return `${(d / 365).toFixed(1)} 年后到期`;
}

/** 到期分级对应的语义色（浅/深色主题通用，用 CSS 变量名） */
export function expiryColorVar(level: ExpiryLevel): string {
  switch (level) {
    case 'expired':
      return 'var(--danger)';
    case 'critical':
      return 'var(--warn)';
    case 'warning':
      return 'var(--caution)';
    case 'ok':
      return 'var(--ok)';
    default:
      return 'var(--text-muted)';
  }
}

/** 金额格式化：按币种选择符号 */
export function fmtMoney(amount: number | undefined, currency = 'CNY'): string {
  if (amount === undefined || !Number.isFinite(amount)) return '—';
  const n = Math.abs(amount) >= 1000 ? amount.toFixed(0) : amount.toFixed(2);
  const sym: Record<string, string> = { CNY: '¥', USD: '$', EUR: '€', JPY: '¥', HKD: 'HK$' };
  return `${sym[currency] ?? ''}${n}${currency === 'CNY' ? '' : ' ' + currency}`;
}

/** 相对时间：几天前 / 几个月前 */
export function fmtAgo(ts: number): string {
  const diff = Date.now() - ts;
  const day = Math.floor(diff / 86400000);
  if (day < 1) return '今天';
  if (day < 7) return `${day} 天前`;
  if (day < 30) return `${Math.floor(day / 7)} 周前`;
  if (day < 365) return `${Math.floor(day / 30)} 个月前`;
  return `${(day / 365).toFixed(1)} 年前`;
}

/** 订阅周期标签 */
export const BILLING_LABEL: Record<string, string> = {
  monthly: '月付',
  quarterly: '季付',
  yearly: '年付',
  lifetime: '买断',
  unknown: '未知',
};

/** 从剪贴板/文本中识别密钥归属的服务商（启发式） */
export function guessProviderFromKey(plain: string): { id: string; name: string } | null {
  const s = (plain || '').trim();
  if (!s) return null;
  const rules: [string, RegExp, string][] = [
    ['anthropic', /^sk-ant-/, 'Anthropic Claude'],
    ['openrouter', /^sk-or-v1-/, 'OpenRouter'],
    ['supabase', /^sbp_/, 'Supabase'],
    ['huggingface', /^hf_/, 'Hugging Face'],
    ['notion', /^ntn_/, 'Notion'],
    ['aws', /^AKIA/, 'AWS'],
    ['github', /^(gh[pousr]_|github_pat_)/, 'GitHub'],
    ['openai', /^sk-proj-/, 'OpenAI'],
  ];
  for (const [id, re, name] of rules) {
    if (re.test(s)) return { id, name };
  }
  return null;
}
