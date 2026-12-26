/**
 * 全局共享类型定义：主进程、preload、渲染进程共用。
 *
 * 注意：本文件只放类型，不放运行时值。
 * IPC 通道常量在 ./ipc-channels，ProviderPreset 数据在 ./providers。
 */
import type { ProviderPreset } from './providers';

export type { ProviderPreset } from './providers';

export type ID = string;

/** 自定义字段的数据类型 */
export type CustomFieldType = 'text' | 'number' | 'date' | 'url' | 'select' | 'textarea' | 'password';

export interface CustomFieldDef {
  key: string;
  label: string;
  type: CustomFieldType;
  options?: string[];
}

/** 资源类型 */
export type ResourceKind = 'link' | 'file' | 'note' | 'secret';

/** 快速添加窗口支持的种类（凭证使用主窗口内的专用编辑器） */
export type QuickAddKind = Exclude<ResourceKind, 'secret'>;

/**
 * 凭证类资源（kind = 'secret'）专用的订阅与余额信息。
 * 这些字段是为了回答「还剩多少钱」「什么时候到期」而设计的。
 */
export interface CredentialMeta {
  /** 服务商标识，如 openai / anthropic / deepseek；用于图标与预设 */
  provider?: string;
  /** 登录账号 / 用户名 */
  username?: string;
  /** 账户余额（单位见 currency） */
  balance?: number;
  /** 余额币种，默认 CNY */
  currency?: string;
  /** 会员 / 套餐名称，如 "Pro 月付" */
  planName?: string;
  /** 会员到期时间（epoch ms）；订阅制资源填写 */
  expiresAt?: number;
  /** 订阅周期 */
  billingCycle?: 'monthly' | 'quarterly' | 'yearly' | 'lifetime' | 'unknown';
  /** 是否自动续费 */
  autoRenew?: boolean;
  /** 续费 / 充值入口链接 */
  renewUrl?: string;
  /** 用量配额描述，如 "每分钟 100 万 tokens" */
  quota?: string;
  /**
   * 当前正在使用这把 API Key / 凭证的应用、项目或环境名称。
   * 只记录当前绑定关系；解除后从列表移除，不涉及服务商侧吊销密钥。
   */
  usedBy?: string[];
}

/**
 * 敏感字段。
 *
 * 重要：secretValue / password 在**主进程内存与 UI 中为明文**，
 * 但写入磁盘前必定经 DPAPI 加密为 cipherValue。
 * 列表查询永远不返回明文，只返回 mask 供掩码展示。
 */
export interface SecretPayload {
  /** API Key / 令牌 / 私钥等，等同密码 */
  secretValue?: string;
  /** 登录密码（与服务商账号密码对应） */
  password?: string;
  /** TOTP 种子（Base32），用于本地生成 6 位动态验证码 */
  totpSecret?: string;
  /** 备用恢复码（服务商提供的 10-20 个一次性码），换行或逗号分隔 */
  recoveryCodes?: string;
  /** 密文（磁盘存储形式），由主进程维护，UI 不应直接读写 */
  cipherValue?: string;
  cipherPassword?: string;
  /** TOTP 种子与恢复码的密文，存储形态同上 */
  cipherTotp?: string;
  cipherRecovery?: string;
  /** cipherTotp / cipherRecovery 的掩码展示串 */
  maskTotp?: string;
  maskRecovery?: string;
  /** 掩码展示串，如 sk-a****xyz9，由主进程生成 */
  mask?: string;
}

/** 用户主动查看凭证时返回的解密结果；failedFields 用于区分字段缺失与解密失败。 */
export interface RevealedSecrets {
  secretValue?: string;
  password?: string;
  totpSecret?: string;
  recoveryCodes?: string;
  available: boolean;
  failedFields: Array<'secretValue' | 'password' | 'totpSecret' | 'recoveryCodes'>;
}

/** 一条资源记录 */
export interface Resource {
  id: ID;
  title: string;
  /** 资源类型：link=链接 / file=本地文件 / note=纯笔记 / secret=凭证订阅 */
  kind: ResourceKind;
  url?: string;
  filePath?: string;
  category?: string;
  tags: string[];
  description?: string;
  notes?: string;
  favorite: boolean;
  /** 自定义字段，key 与自定义字段定义对应 */
  custom: Record<string, string>;
  createdAt: number;
  updatedAt: number;
  /** 首次录入来源：manual / quick / import / clipboard */
  source?: string;
  /** 抓取到的站点名 / 文件名等辅助信息 */
  siteName?: string;
  /** 凭证订阅信息（仅 kind='secret' 时有意义） */
  credential?: CredentialMeta;
  /** 敏感字段（仅 kind='secret' 时有意义） */
  secret?: SecretPayload;
}

export type NewResource = Omit<Resource, 'id' | 'createdAt' | 'updatedAt'> & {
  id?: ID;
  createdAt?: number;
  updatedAt?: number;
};

/** 分类查询时返回的排序字段 */
export type SortField = 'createdAt' | 'updatedAt' | 'title' | 'category' | 'expiresAt' | 'balance';
export type SortOrder = 'asc' | 'desc';

/** 检索与筛选条件 */
export interface FilterQuery {
  /** 全文关键词 */
  text?: string;
  categories?: string[];
  tags?: string[];
  /** 标签匹配模式：any=任一命中，all=全部命中 */
  tagMode?: 'any' | 'all';
  favorite?: boolean;
  kind?: ResourceKind;
  /** 类型筛选：多选（比 kind 更灵活，侧栏与看板共用） */
  kinds?: ResourceKind[];
  /** 时间范围：按创建时间 */
  from?: number;
  to?: number;
  /** 时间字段选择 */
  dateField?: 'createdAt' | 'updatedAt' | 'expiresAt';
  sortBy?: SortField;
  sortOrder?: SortOrder;
  limit?: number;
  /** 仅看 N 天内到期的订阅 */
  expiringWithinDays?: number;
  /** 仅看余额低于该值的凭证 */
  balanceBelow?: number;
  /** 仅看缺少密钥的凭证 */
  missingSecret?: boolean;
}

/** 保存的筛选条件 */
export interface SavedFilter {
  id: ID;
  name: string;
  query: FilterQuery;
  /** 内置项不可删除 */
  builtin?: boolean;
  createdAt: number;
}

export interface AppSettings {
  /** 快速录入全局快捷键，如 'Control+Shift+V' */
  quickAddShortcut: string;
  /** 主窗口显示/隐藏全局快捷键 */
  toggleWindowShortcut: string;
  /** 启动时最小化到托盘 */
  startMinimized: boolean;
  /** 关闭窗口时最小化到托盘而非退出 */
  closeToTray: boolean;
  /** 抓取链接时超时毫秒 */
  fetchTimeout: number;
  /** ��动备份：每次退出时备份 */
  autoBackup: boolean;
  /** 备份保留份数 */
  backupKeep: number;
  /** 主题 */
  theme: 'light' | 'dark' | 'system';
  /** 自定义字段定义 */
  customFields: CustomFieldDef[];
  /** 窗口位置与尺寸记忆 */
  windowBounds?: { x?: number; y?: number; width: number; height: number };
  /** 启动时默认打开的页签 */
  defaultView?: ViewId;
  /** 到期提醒提前天数 */
  expiryWarnDays: number;
  /** 低余额提醒阈值 */
  lowBalanceThreshold: number;
  /** 复制敏感信息后自动清空剪贴板的秒数，0 表示不清空 */
  clipboardClearSeconds: number;
  /** 列表默认每页条数 */
  pageSize: number;
  /** 界面动效强度：0=关闭 1=精简 2=完整 */
  motionLevel: 0 | 1 | 2;
  /** 侧栏折叠 */
  sidebarCollapsed?: boolean;
  /** 到期/余额提醒推送到系统通知中心 */
  notifyExpiry: boolean;
  /** 每日提醒检查的时间点（0-23 整点） */
  notifyHour: number;
  /** 开机自启（登录后自动运行） */
  launchAtLogin: boolean;
  /** 窗口背景材质：none=跟随主题纯色；mica=Windows 11 云母（Win11 22H2+ 才生效） */
  windowMaterial: 'none' | 'mica';
  /** 深色主题下使用 OLED 纯黑底 */
  oledBlack: boolean;
  /** 强调色跟随 Windows 系统设置 */
  accentFollowSystem: boolean;
}

/** 侧栏 / 顶栏的视图标识 */
export type ViewId = 'all' | 'secret' | 'expiring' | 'lowBalance' | 'category' | 'tag' | 'saved';

/** 磁盘上的完整数据文件结构 */
export interface Database {
  version: number;
  resources: Resource[];
  savedFilters: SavedFilter[];
  settings: AppSettings;
  categories: string[];
  tags: string[];
  createdAt: number;
  updatedAt: number;
}

/** 到期与余额提醒等级 */
export type AlertLevel = 'expired' | 'critical' | 'warning' | 'ok' | 'none';

/** 单条订阅提醒（看板与列表角标使用） */
export interface SubscriptionAlert {
  id: ID;
  title: string;
  provider?: string;
  level: AlertLevel;
  /** 距离到期的天数，负数表示已过期 */
  daysLeft?: number;
  expiresAt?: number;
  balance?: number;
  currency?: string;
  autoRenew?: boolean;
  renewUrl?: string;
}

/** 订阅与余额看板聚合数据 */
export interface SubscriptionDashboard {
  /** 凭证总数 */
  total: number;
  /** 有密钥的凭证数 */
  withSecret: number;
  /** 缺少密钥的凭证（需要补录） */
  missingSecret: number;
  /** 已过期 */
  expired: SubscriptionAlert[];
  /** 7 天内到期 */
  critical: SubscriptionAlert[];
  /** 30 天内到期 */
  warning: SubscriptionAlert[];
  /** 低余额 */
  lowBalance: SubscriptionAlert[];
  /** 全部余额合计（按币种分组） */
  totalBalance: { currency: string; amount: number }[];
  /** 全部订阅年度支出估算（按年化，含月付×12/季付×4） */
  monthlySpend: number;
  yearlySpend: number;
  currency: string;
  /**
   * 到期时间轴数据：所有带到期日的订阅，按到期日排序。
   * 与 expired/critical/warning 不同——那三组只覆盖临近窗口，
   * 时间轴需要「未来 12 个月」全量，才能回答「下个月要续哪几个」。
   */
  timeline: SubscriptionAlert[];
}

/** 统计信息（侧栏展示） */
export interface Stats {
  total: number;
  favorite: number;
  links: number;
  files: number;
  notes: number;
  /** 凭证 / 订阅类 */
  secrets: number;
  categories: { name: string; count: number }[];
  tags: { name: string; count: number }[];
  addedToday: number;
  addedLast7Days: number;
  storageBytes: number;
  /** 即将到期数量（含已过期） */
  expiringSoon: number;
  /** 低余额数量 */
  lowBalance: number;
}

/** 抓取链接元信息结果 */
export interface FetchedMeta {
  url: string;
  title: string;
  description?: string;
  siteName?: string;
  ok: boolean;
  error?: string;
}

/** 导入预览（内部携带已选文件路径） */
export interface ImportPreview {
  total: number;
  columns: string[];
  sample: Record<string, string>[];
  format: 'csv' | 'json';
  errors: string[];
  /** 内部字段：所选文件的绝对路径，提交导入时回传 */
  __file?: string;
}

export interface ImportResult {
  inserted: number;
  updated: number;
  skipped: number;
  categoriesCreated: string[];
  tagsCreated: string[];
  errors: string[];
}

/** 批量操作类型 */
export type BatchAction =
  | { type: 'favorite'; value: boolean }
  | { type: 'addTags'; tags: string[] }
  | { type: 'removeTags'; tags: string[] }
  | { type: 'setCategory'; category: string }
  | { type: 'clearCategory' }
  | { type: 'setKind'; kind: ResourceKind }
  | { type: 'extendExpiry'; days: number }
  | { type: 'delete' };

export interface OpResult {
  ok: boolean;
  affected: number;
  message?: string;
}

/** IPC 通道名常量见 ./ipc-channels */

/** preload 暴露给渲染进程的 API 形状 */
export interface VaultAPI {
  /** 桌面集成能力探测：材质 / 通知 / 自启 / 系统强调色 */
  getCapabilities(): Promise<SystemCapabilities>;
  /** 发送一条测试通知，供设置页验证通知通道是否打通 */
  testNotification(): Promise<{ ok: boolean; message: string }>;

  listResources(query: FilterQuery): Promise<Resource[]>;
  getResource(id: ID): Promise<Resource | null>;
  createResource(data: NewResource): Promise<Resource>;
  updateResource(id: ID, patch: Partial<Resource>): Promise<Resource | null>;
  deleteResources(ids: ID[]): Promise<OpResult>;
  batchUpdate(ids: ID[], action: BatchAction): Promise<OpResult>;
  getStats(): Promise<Stats>;
  exportSelected(ids: ID[]): Promise<{ ok: boolean; path?: string; canceled?: boolean }>;

  fetchMeta(url: string): Promise<FetchedMeta>;

  // 凭证与订阅
  /** 解密并返回明文密钥 / 密码（仅在用户点击「显示」时调用） */
  revealSecret(id: ID): Promise<RevealedSecrets>;
  /** 更新凭证的敏感字段与订阅信息 */
  updateSecret(
    id: ID,
    patch: { secretValue?: string; password?: string; credential?: CredentialMeta },
  ): Promise<Resource | null>;
  /** 订阅与余额看板聚合数据 */
  getDashboard(): Promise<SubscriptionDashboard>;
  /** 服务商预设目录 */
  getPresets(): Promise<ProviderPreset[]>;
  /** 写入剪贴板（按设置自动延时清空） */
  writeClipboard(text: string, sensitive?: boolean): Promise<{ ok: boolean; clearIn?: number }>;
  /** 立即清空剪贴板 */
  clearClipboard(): Promise<void>;

  renameCategory(from: string, to: string): Promise<OpResult>;
  deleteCategory(name: string): Promise<OpResult>;
  renameTag(from: string, to: string): Promise<OpResult>;
  deleteTag(name: string): Promise<OpResult>;

  listFilters(): Promise<SavedFilter[]>;
  saveFilter(name: string, query: FilterQuery): Promise<SavedFilter>;
  deleteFilter(id: ID): Promise<OpResult>;

  getSettings(): Promise<AppSettings>;
  setSettings(patch: Partial<AppSettings>): Promise<AppSettings>;

  pickAndPreviewImport(): Promise<ImportPreview | null>;
  commitImport(preview: ImportPreview, dedupe: boolean): Promise<ImportResult>;
  /** 选择一个本地文件，返回绝对路径；取消时返回 null */
  pickLocalFile(): Promise<string | null>;
  exportAll(): Promise<{ ok: boolean; path?: string; canceled?: boolean }>;
  backupNow(): Promise<{ ok: boolean; path?: string }>;
  listBackups(): Promise<{ name: string; path: string; size: number; mtime: number }[]>;
  restoreBackup(path: string): Promise<{ ok: boolean; message: string }>;
  openPath(path: string): Promise<boolean>;
  showItem(path: string): Promise<void>;
  openExternal(url: string): Promise<void>;
  reloadData(): Promise<void>;

  quickAdd(kind?: QuickAddKind): Promise<void>;
  openSettings(): Promise<void>;
  minimize(): Promise<void>;
  maximize(): Promise<boolean>;
  close(): Promise<void>;
  isMaximized(): Promise<boolean>;
  setTheme(theme: AppSettings['theme']): Promise<void>;
  quit(): Promise<void>;

  onQuickAdd(cb: (kind?: QuickAddKind) => void): () => void;
  onDataChanged(cb: () => void): () => void;
  onThemeChanged(cb: (theme: AppSettings['theme']) => void): () => void;
  onToast(cb: (msg: string, kind?: 'info' | 'error' | 'success') => void): () => void;
  onClipboardCleared(cb: () => void): () => void;
  onFocusAlerts(cb: () => void): () => void;
  platform: string;
  version: string;
}

/** 桌面集成能力探测结果：设置页据此决定哪些开关可用（而不是给出假开关） */
export interface SystemCapabilities {
  platform: string;
  /** 是否支持 Windows 11 云母材质（Win11 22H2 起） */
  mica: boolean;
  /** 是否支持系统通知 */
  notifications: boolean;
  /** 是否支持开机自启 */
  launchAtLogin: boolean;
  /** 系统强调色 #RRGGBB；取不到为 null */
  accentColor: string | null;
}
