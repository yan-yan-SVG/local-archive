/**
 * 服务商预设目录。
 *
 * 目的：让录入凭证时只需「选服务商 → 填密钥」，而不是从零回忆服务名、
 * 官网地址、余额页入口、套餐名、密钥前缀格式。
 *
 * 字段说明：
 *  - id：稳定标识，写入资源后可据此渲染品牌色与图标
 *  - category：分组，决定预设面板的分区
 *  - keyPrefix：该服务密钥的常见前缀，用于输入校验与掩码提示
 *  - consoleUrl：控制台地址（用于「打开余额页」快捷入口）
 *  - defaultTags：自动打上的标签
 *  - planHints：常见套餐名，供下拉选择
 *  - currency：该服务余额的默认币种
 */

export interface ProviderPreset {
  id: string;
  /** 显示名 */
  name: string;
  /** 分组 */
  category: 'ai' | 'cloud' | 'dev' | 'design' | 'finance' | 'office' | 'other';
  /** 品牌主色（HEX），用于左侧色块与图标底色 */
  color: string;
  /** 简称/图标字符（1-2 个字符） */
  short: string;
  /** 官网 */
  website?: string;
  /** 控制台 / 密钥管理页 */
  consoleUrl?: string;
  /** 余额与账单页 */
  billingUrl?: string;
  /** 密钥常见前缀，用于提示与校验 */
  keyPrefix?: string;
  /** 默认币种 */
  currency?: string;
  /** 常见套餐 */
  planHints?: string[];
  /** 自动标签 */
  defaultTags?: string[];
  /** 是否支持按量计费（有余额概念） */
  hasBalance?: boolean;
  /** 备注提示 */
  note?: string;
}

export const PROVIDER_PRESETS: ProviderPreset[] = [
  // ---------- AI 大模型 ----------
  {
    id: 'openai',
    name: 'OpenAI',
    category: 'ai',
    color: '#10a37f',
    short: 'OA',
    website: 'https://platform.openai.com',
    consoleUrl: 'https://platform.openai.com/api-keys',
    billingUrl: 'https://platform.openai.com/settings/organization/billing/overview',
    keyPrefix: 'sk-',
    currency: 'USD',
    planHints: ['Pay-as-you-go', 'Plus $20/月', 'Pro $200/月', 'Team $25/用户/月'],
    defaultTags: ['OpenAI', 'AI'],
    hasBalance: true,
    note: 'ChatGPT 订阅与 API 平台是两套账单，需分别记录',
  },
  {
    id: 'anthropic',
    name: 'Anthropic (Claude)',
    category: 'ai',
    color: '#d97757',
    short: 'CL',
    website: 'https://console.anthropic.com',
    consoleUrl: 'https://console.anthropic.com/settings/keys',
    billingUrl: 'https://console.anthropic.com/settings/plans',
    keyPrefix: 'sk-ant-',
    currency: 'USD',
    planHints: ['Free', 'Pro $20/月', 'Max $100/月', 'Max $200/月', 'Team $30/用户/月'],
    defaultTags: ['Claude', 'AI'],
    hasBalance: true,
    note: 'Codex / Claude Code 使用的是 API Key，与订阅账号分开',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    category: 'ai',
    color: '#4d6bfe',
    short: 'DS',
    website: 'https://platform.deepseek.com',
    consoleUrl: 'https://platform.deepseek.com/api_keys',
    billingUrl: 'https://platform.deepseek.com/usage',
    keyPrefix: 'sk-',
    currency: 'CNY',
    planHints: ['按量计费'],
    defaultTags: ['DeepSeek', 'AI'],
    hasBalance: true,
    note: '国内直连，按 CNY 计费，性价比高',
  },
  {
    id: 'moonshot',
    name: 'Moonshot (Kimi)',
    category: 'ai',
    color: '#1f1f1f',
    short: 'KM',
    website: 'https://platform.moonshot.cn',
    consoleUrl: 'https://platform.moonshot.cn/console/api-keys',
    billingUrl: 'https://platform.moonshot.cn/console/account/billing',
    keyPrefix: 'sk-',
    currency: 'CNY',
    planHints: [' moonshot-v1-8k', 'moonshot-v1-32k', '按量计费'],
    defaultTags: ['Kimi', 'AI'],
    hasBalance: true,
  },
  {
    id: 'zhipu',
    name: '智谱 AI (GLM)',
    category: 'ai',
    color: '#3859ff',
    short: 'GL',
    website: 'https://open.bigmodel.cn',
    consoleUrl: 'https://open.bigmodel.cn/usercenter/apikeys',
    billingUrl: 'https://open.bigmodel.cn/usercenter/bill',
    keyPrefix: '',
    currency: 'CNY',
    planHints: ['GLM-4 免费', 'GLM-4-Plus', '按量计费'],
    defaultTags: ['智谱', 'GLM', 'AI'],
    hasBalance: true,
  },
  {
    id: 'qianfan',
    name: '百度智能云千帆',
    category: 'ai',
    color: '#4e6ef2',
    short: 'BF',
    website: 'https://cloud.baidu.com/product/wenxinworkshop',
    consoleUrl: 'https://console.bce.baidu.com/qianfan/ais/console/apiKey',
    billingUrl: 'https://console.bce.baidu.com/qianfan/ais/console/bill',
    keyPrefix: '',
    currency: 'CNY',
    planHints: ['免费额度', 'ERNIE Speed', 'ERNIE Lite'],
    defaultTags: ['百度', '千帆', 'AI'],
    hasBalance: true,
  },
  {
    id: 'dashscope',
    name: '阿里云百炼 (通义)',
    category: 'ai',
    color: '#ff6a00',
    short: 'DQ',
    website: 'https://bailian.console.aliyun.com',
    consoleUrl: 'https://bailian.console.aliyun.com/?apiKey=1',
    billingUrl: 'https://usercenter.aliyun.com/home',
    keyPrefix: 'sk-',
    currency: 'CNY',
    planHints: ['qwen-plus', 'qwen-max', 'qwen-turbo', '按量计费'],
    defaultTags: ['阿里云', '通义', 'AI'],
    hasBalance: true,
  },
  {
    id: 'siliconflow',
    name: '硅基流动 SiliconFlow',
    category: 'ai',
    color: '#6d28d9',
    short: 'SF',
    website: 'https://siliconflow.cn',
    consoleUrl: 'https://cloud.siliconflow.cn/account/ak',
    billingUrl: 'https://cloud.siliconflow.cn/account/billing',
    keyPrefix: 'sk-',
    currency: 'CNY',
    planHints: ['按量计费', '订阅套餐'],
    defaultTags: ['硅基流动', 'AI'],
    hasBalance: true,
    note: '聚合平台，一个 Key 可调多家开源模型',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    category: 'ai',
    color: '#6467f2',
    short: 'OR',
    website: 'https://openrouter.ai',
    consoleUrl: 'https://openrouter.ai/keys',
    billingUrl: 'https://openrouter.ai/credits',
    keyPrefix: 'sk-or-',
    currency: 'USD',
    planHints: ['按量计费', '充值制'],
    defaultTags: ['OpenRouter', 'AI'],
    hasBalance: true,
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    category: 'ai',
    color: '#4285f4',
    short: 'GM',
    website: 'https://aistudio.google.com',
    consoleUrl: 'https://aistudio.google.com/app/apikey',
    currency: 'USD',
    planHints: ['Free', 'AI Studio 免费额度'],
    defaultTags: ['Gemini', 'AI'],
    hasBalance: true,
  },
  {
    id: 'huggingface',
    name: 'Hugging Face',
    category: 'ai',
    color: '#ffcc4d',
    short: 'HF',
    website: 'https://huggingface.co/settings/tokens',
    consoleUrl: 'https://huggingface.co/settings/tokens',
    keyPrefix: 'hf_',
    currency: 'USD',
    planHints: ['Free', 'PRO $9/月'],
    defaultTags: ['HuggingFace'],
  },
  {
    id: 'volcengine',
    name: '火山引擎 (豆包)',
    category: 'ai',
    color: '#1d4ed8',
    short: 'VK',
    website: 'https://console.volcengine.com/ark',
    consoleUrl: 'https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey',
    billingUrl: 'https://console.volcengine.com/ark/region:ark+cn-beijing/billing',
    keyPrefix: '',
    currency: 'CNY',
    planHints: ['doubao-pro', 'doubao-lite', '按量计费'],
    defaultTags: ['火山引擎', '豆包', 'AI'],
    hasBalance: true,
  },

  // ---------- 云与基础设施 ----------
  {
    id: 'aliyun',
    name: '阿里云',
    category: 'cloud',
    color: '#ff6a00',
    short: '阿里',
    website: 'https://ram.console.aliyun.com',
    consoleUrl: 'https://ram.console.aliyun.com/manage/ak',
    billingUrl: 'https://usercenter.aliyun.com/home',
    currency: 'CNY',
    defaultTags: ['阿里云'],
    hasBalance: true,
  },
  {
    id: 'tencent',
    name: '腾讯云',
    category: 'cloud',
    color: '#0052d9',
    short: '腾讯',
    website: 'https://console.cloud.tencent.com/cam',
    consoleUrl: 'https://console.cloud.tencent.com/cam/capi',
    billingUrl: 'https://console.cloud.tencent.com/expense',
    currency: 'CNY',
    defaultTags: ['腾讯云'],
    hasBalance: true,
  },
  {
    id: 'aws',
    name: 'AWS',
    category: 'cloud',
    color: '#ff9900',
    short: 'AWS',
    website: 'https://console.aws.amazon.com',
    consoleUrl: 'https://console.aws.amazon.com/iam/home#/security_credentials',
    keyPrefix: 'AKIA',
    currency: 'USD',
    defaultTags: ['AWS'],
    hasBalance: true,
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    category: 'cloud',
    color: '#f38020',
    short: 'CF',
    website: 'https://dash.cloudflare.com/profile/api-tokens',
    consoleUrl: 'https://dash.cloudflare.com/profile/api-tokens',
    billingUrl: 'https://dash.cloudflare.com/billing',
    currency: 'USD',
    planHints: ['Free', 'Pro $20/月', 'Business $200/月'],
    defaultTags: ['Cloudflare'],
    hasBalance: true,
  },
  {
    id: 'vercel',
    name: 'Vercel',
    category: 'dev',
    color: '#000000',
    short: 'VC',
    website: 'https://vercel.com/dashboard',
    consoleUrl: 'https://vercel.com/account/tokens',
    billingUrl: 'https://vercel.com/dashboard/billing',
    currency: 'USD',
    planHints: ['Hobby 免费', 'Pro $20/月', 'Team $20/用户/月'],
    defaultTags: ['Vercel'],
    hasBalance: true,
  },
  {
    id: 'github',
    name: 'GitHub',
    category: 'dev',
    color: '#24292f',
    short: 'GH',
    website: 'https://github.com/settings/tokens',
    consoleUrl: 'https://github.com/settings/tokens',
    billingUrl: 'https://github.com/settings/billing',
    currency: 'USD',
    planHints: ['Free', 'Team $4/用户/月', 'Enterprise'],
    defaultTags: ['GitHub'],
    hasBalance: true,
    note: '注意区分 Personal Access Token 与 Copilot 订阅',
  },
  {
    id: 'supabase',
    name: 'Supabase',
    category: 'dev',
    color: '#3ecf8e',
    short: 'SB',
    website: 'https://supabase.com/dashboard/account/api-tokens',
    consoleUrl: 'https://supabase.com/dashboard/account/api-tokens',
    billingUrl: 'https://supabase.com/dashboard/org/billing/overview',
    keyPrefix: 'sbp_',
    currency: 'USD',
    planHints: ['Free', 'Pro $25/月'],
    defaultTags: ['Supabase'],
    hasBalance: true,
  },
  {
    id: 'sentry',
    name: 'Sentry',
    category: 'dev',
    color: '#362d59',
    short: 'SY',
    website: 'https://sentry.io/settings/projects/auth-tokens/',
    consoleUrl: 'https://sentry.io/settings/projects/auth-tokens/',
    billingUrl: 'https://sentry.io/organizations/',
    currency: 'USD',
    planHints: ['Developer 免费', 'Team $26/月', 'Business $80/月'],
    defaultTags: ['Sentry'],
    hasBalance: true,
  },

  // ---------- 设计 ----------
  {
    id: 'figma',
    name: 'Figma',
    category: 'design',
    color: '#f24e1e',
    short: 'FG',
    website: 'https://www.figma.com/settings',
    consoleUrl: 'https://www.figma.com/settings',
    currency: 'USD',
    planHints: ['Starter 免费', 'Professional $15/月', 'Organization $55/成员/月'],
    defaultTags: ['Figma'],
    hasBalance: true,
  },
  {
    id: 'adobe',
    name: 'Adobe Creative Cloud',
    category: 'design',
    color: '#fa0f00',
    short: 'AD',
    website: 'https://account.adobe.com/plans',
    consoleUrl: 'https://account.adobe.com/plans',
    currency: 'USD',
    planHints: ['单应用', 'CC Photography $9.99/月', 'All Apps $59.99/月'],
    defaultTags: ['Adobe'],
    hasBalance: true,
  },

  // ---------- 办公与订阅 ----------
  {
    id: 'notion',
    name: 'Notion',
    category: 'office',
    color: '#000000',
    short: 'NO',
    website: 'https://www.notion.so/my-integrations',
    consoleUrl: 'https://www.notion.so/my-integrations',
    billingUrl: 'https://www.notion.so/settings/plans',
    keyPrefix: 'ntn_',
    currency: 'USD',
    planHints: ['Free', 'Plus $10/月', 'Business $20/用户/月'],
    defaultTags: ['Notion'],
    hasBalance: true,
  },
  {
    id: 'jetbrains',
    name: 'JetBrains',
    category: 'dev',
    color: '#000000',
    short: 'JB',
    website: 'https://account.jetbrains.com/my-subscription',
    consoleUrl: 'https://account.jetbrains.com/my-subscription',
    currency: 'USD',
    planHints: ['Community 免费', 'All Products Pack $19/月', '学生免费'],
    defaultTags: ['JetBrains'],
    hasBalance: true,
  },
  {
    id: 'apple',
    name: 'Apple',
    category: 'office',
    color: '#1d1d1f',
    short: 'AP',
    website: 'https://appleid.apple.com',
    consoleUrl: 'https://appleid.apple.com',
    currency: 'CNY',
    planHints: ['iCloud 50GB', 'iCloud 200GB', 'Apple One'],
    defaultTags: ['Apple'],
    hasBalance: true,
  },
  {
    id: 'netease',
    name: '网易云音乐',
    category: 'office',
    color: '#c20c0c',
    short: '163',
    website: 'https://music.163.com',
    currency: 'CNY',
    planHints: ['黑胶 VIP ¥15/月', '黑胶 VIP ¥88/年', '家庭会员'],
    defaultTags: ['网易云'],
    hasBalance: true,
  },
  {
    id: 'bilibili',
    name: '哔哩哔哩',
    category: 'office',
    color: '#fb7299',
    short: 'B',
    website: 'https://account.bilibili.com',
    currency: 'CNY',
    planHints: ['大会员 ¥25/月', '大会员 ¥198/年'],
    defaultTags: ['B站'],
    hasBalance: true,
  },
  {
    id: 'youku',
    name: '优酷 / 视频会员',
    category: 'office',
    color: '#1c6eff',
    short: 'YK',
    currency: 'CNY',
    planHints: ['连续包月', '年度会员'],
    defaultTags: ['视频会员'],
    hasBalance: true,
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT Plus',
    category: 'ai',
    color: '#10a37f',
    short: 'GP',
    website: 'https://chat.openai.com',
    consoleUrl: 'https://platform.openai.com/api-keys',
    billingUrl: 'https://chatgpt.com/#settings/Subscription',
    currency: 'USD',
    planHints: ['Plus $20/月', 'Pro $200/月', 'Team'],
    defaultTags: ['ChatGPT', 'AI'],
    hasBalance: true,
    note: '订阅与 API 分开计费，API Key 请另建一条记录',
  },
  {
    id: 'claude-pro',
    name: 'Claude Pro / Max',
    category: 'ai',
    color: '#d97757',
    short: 'CP',
    website: 'https://claude.ai',
    consoleUrl: 'https://console.anthropic.com/settings/keys',
    billingUrl: 'https://claude.ai/settings/billing',
    currency: 'USD',
    planHints: ['Pro $20/月', 'Max 5× $100/月', 'Max 20× $200/月'],
    defaultTags: ['Claude', 'AI'],
    hasBalance: true,
    note: '订阅账号与 API Key 分开记录',
  },

  // ---------- 其他常用 ----------
  {
    id: 'custom',
    name: '其他 / 自定义',
    category: 'other',
    color: '#64748b',
    short: '★',
    currency: 'CNY',
    defaultTags: [],
    hasBalance: true,
    note: '数据库、Redis、内部系统等，自行填写名称与链接',
  },
];

/** 按 id 查找预设 */
export function findPreset(id?: string): ProviderPreset | undefined {
  if (!id) return undefined;
  return PROVIDER_PRESETS.find((p) => p.id === id);
}

/** 按 id 列表批量查找（渲染时避免 O(n²)） */
export function presetMap(): Map<string, ProviderPreset> {
  return new Map(PROVIDER_PRESETS.map((p) => [p.id, p]));
}

/** 分组标题 */
export const PRESET_CATEGORY_LABEL: Record<ProviderPreset['category'], string> = {
  ai: 'AI 大模型',
  cloud: '云与基础设施',
  dev: '开发工具',
  design: '设计工具',
  office: '办公与订阅',
  finance: '金融支付',
  other: '其他',
};