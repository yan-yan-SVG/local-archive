import type { AppSettings, Database, SavedFilter } from '../shared/types';

export const DEFAULT_SETTINGS: AppSettings = {
  quickAddShortcut: 'Control+Shift+V',
  toggleWindowShortcut: 'Control+Shift+R',
  startMinimized: false,
  closeToTray: true,
  fetchTimeout: 8000,
  autoBackup: true,
  backupKeep: 10,
  theme: 'light',
  customFields: [
    { key: 'author', label: '作者/来源', type: 'text' },
    { key: 'rating', label: '重要程度', type: 'select', options: ['高', '中', '低'] },
    { key: 'dueDate', label: '计划完成日期', type: 'date' },
  ],
  defaultView: 'all',
  /** 到期前 30 天开始提醒 */
  expiryWarnDays: 30,
  /** 余额低于 10 时提醒（按各自币种比较） */
  lowBalanceThreshold: 10,
  /** 复制敏感信息后 30 秒清空剪贴板 */
  clipboardClearSeconds: 30,
  pageSize: 200,
  /** 完整动效 */
  motionLevel: 2,
  sidebarCollapsed: false,
  /** 到期提醒默认推送到系统通知中心 */
  notifyExpiry: true,
  /** 每天早上 9 点检查一次 */
  notifyHour: 9,
  /** 开机自启默认关闭，由用户主动开启 */
  launchAtLogin: false,
  /** 默认不启用材质，保证可读性与旧系统一致 */
  windowMaterial: 'none',
  /** 默认不启用 OLED 纯黑 */
  oledBlack: false,
  /** 默认使用应用自带强调色 */
  accentFollowSystem: false,
};

/** 内置分类，首次启动时创建，让用户一开始就有合理的归类框架 */
export const DEFAULT_CATEGORIES = [
  'AI 服务',
  '开发工具',
  '云服务',
  '设计工具',
  '会员订阅',
  '账号凭证',
  '技术资料',
  '待整理',
];

export function emptyDatabase(): Database {
  const ts = Date.now();
  return {
    version: 2,
    resources: [],
    savedFilters: [] as SavedFilter[],
    settings: { ...DEFAULT_SETTINGS },
    categories: [...DEFAULT_CATEGORIES],
    tags: [],
    createdAt: ts,
    updatedAt: ts,
  };
}
