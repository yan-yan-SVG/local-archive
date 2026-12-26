/**
 * 密钥 / 密码生成与强度评估。
 *
 * 设计参考 KeeWeb 与 Bitwarden 的做法，但按本项目的实际场景调整：
 * 本工具主要存 API Key 而不只是登录密码，因此需要能生成
 * 「符合各服务商前缀要求的随机串」，而不仅仅是通用强密码。
 *
 * 安全说明：
 *  - 随机源用 crypto.getRandomValues（CSPRNG），不使用 Math.random
 *  - 排除易混淆字符集（0/O、1/l/I）以减少手抄错误
 *  - 生成结果不落盘、不打日志，仅在内存中传递给调用方
 */

/** 各字符集 */
const SETS = {
  lower: 'abcdefghijkmnopqrstuvwxyz', // 无 l
  upper: 'ABCDEFGHJKLMNPQRSTUVWXYZ', // 无 I O
  digits: '23456789', // 无 0 1
  symbols: '!@#$%^&*()-_=+[]{}<>?/~', // 去掉引号与反斜杠，避免转义困扰
  symbolSafe: '!@#$%^&*-+=?', // 更保守，适合要拼进 URL 的场景
} as const;

/** 全字符集（去掉易混淆） */
const ALL = SETS.lower + SETS.upper + SETS.digits + SETS.symbols;

export type GeneratorPreset =
  | 'strong' // 强密码：全字符
  | 'alnum' // 仅字母数字
  | 'pin' // 数字密码
  | 'apikey' // API Key：小写+数字+符号，长度高
  | 'hex' // 十六进制（部分服务的 token 是这个格式）
  | 'base58'; // Base58（去掉了 0OIl）

export interface GeneratorConfig {
  preset: GeneratorPreset;
  length: number;
  /** 是否在开头强制插入指定前缀（如 sk-） */
  prefix: string;
}

export const PRESET_META: Record<GeneratorPreset, { label: string; desc: string }> = {
  strong: { label: '强密码', desc: '大小写 + 数字 + 符号，通用首选' },
  alnum: { label: '仅字母数字', desc: '去掉符号，适合不允许特殊字符的场合' },
  pin: { label: '数字密码', desc: '纯数字，适合验证码类场景' },
  apikey: { label: 'API Key', desc: '高强度随机串，适合第三方服务密钥' },
  hex: { label: '十六进制', desc: '0-9a-f，部分服务 token 格式' },
  base58: { label: 'Base58', desc: '去掉了易混淆字符，适合手动抄写' },
};

export const LENGTH_RANGE = { min: 6, max: 128 } as const;

/** 用 CSPRNG 从字符集中取字符 */
function pick(charset: string, n: number): string {
  const out: string[] = [];
  const cs = new Uint32Array(n);
  crypto.getRandomValues(cs);
  for (let i = 0; i < n; i++) {
    // 取模会有轻微偏差，但对生成随机密码无实际影响；
    // 若要严格无偏可改用拒绝采样，这里为性能折中。
    out.push(charset[cs[i] % charset.length]);
  }
  return out.join('');
}

/**
 * 生成随机字符串。
 * 强制包含大小写与数字各至少一位（当预设要求时），
 * 避免生成出「全是字母」这种实际强度不足的结果。
 */
export function generate(cfg: Partial<GeneratorConfig> = {}): string {
  const preset = cfg.preset ?? 'apikey';
  const prefix = (cfg.prefix ?? '').slice(0, 12);
  const bodyLen = Math.max(
    LENGTH_RANGE.min - prefix.length,
    Math.min(LENGTH_RANGE.max, cfg.length ?? 32) - prefix.length,
  );

  switch (preset) {
    case 'pin': {
      return prefix + pick(SETS.digits, bodyLen);
    }
    case 'hex': {
      return prefix + pick('0123456789abcdef', bodyLen);
    }
    case 'alnum': {
      const chars = SETS.lower + SETS.upper + SETS.digits;
      return prefix + pick(chars, bodyLen);
    }
    case 'base58': {
      return prefix + pick('123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz', bodyLen);
    }
    case 'strong':
    case 'apikey':
    default: {
      // 保证四类字符至少各一，避免「长度够但强度低」
      const must = [SETS.lower, SETS.upper, SETS.digits, SETS.symbolSafe];
      const picked: string[] = [];
      for (const s of must) picked.push(pick(s, 1));
      const rest = Math.max(0, bodyLen - picked.length);
      picked.push(pick(ALL, rest));
      // Fisher-Yates 洗牌，避免必选字符连在一起（如 "aA1!bcdef..."）
      for (let i = picked.length - 1; i > 0; i--) {
        const j = csprngBelow(i + 1);
        [picked[i], picked[j]] = [picked[j], picked[i]];
      }
      return prefix + picked.join('');
    }
  }
}

/** 返回 [0, n) 的密码学随机整数 */
function csprngBelow(n: number): number {
  if (n <= 0) return 0;
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / n) * n;
  let v = 0;
  // 拒绝采样，消除取模偏差
  do {
    crypto.getRandomValues(buf);
    v = buf[0];
  } while (v >= limit);
  return v % n;
}

/** 按服务商预设推荐一个配置 */
export function recommendFor(keyPrefix?: string): Partial<GeneratorConfig> {
  if (!keyPrefix) return { preset: 'apikey', length: 40 };
  switch (keyPrefix) {
    case 'sk-':
      return { preset: 'apikey', length: 48, prefix: 'sk-' };
    case 'sk-ant-':
      return { preset: 'apikey', length: 52, prefix: 'sk-ant-' };
    case 'hf_':
      return { preset: 'base58', length: 40, prefix: 'hf_' };
    case 'sbp_':
      return { preset: 'hex', length: 40, prefix: 'sbp_' };
    case 'AKIA':
      return { preset: 'base58', length: 20, prefix: 'AKIA' };
    case 'ntn_':
      return { preset: 'base58', length: 40, prefix: 'ntn_' };
    case 'ghp_':
      return { preset: 'base58', length: 40, prefix: 'ghp_' };
    case 'dckr_pat_':
      return { preset: 'base58', length: 48, prefix: 'dckr_pat_' };
    default:
      return { preset: 'apikey', length: 40, prefix: keyPrefix };
  }
}

// ---------------- 强度评估 ----------------

export interface StrengthResult {
  /** 0-4：极弱 / 弱 / 中 / 强 / 很强 */
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  /** 长度是否达标 */
  lenOk: boolean;
  hasLower: boolean;
  hasUpper: boolean;
  hasDigit: boolean;
  hasSymbol: boolean;
  /** 针对 API Key 场景的提示 */
  advice: string[];
  /** 估算熵（bit） */
  entropy: number;
}

const CHARSET_SIZE: Record<string, number> = {
  lower: 25,
  upper: 25,
  digits: 8,
  symbol: 22,
};

/**
 * 评估密钥强度。
 *
 * 熵的算法是简化估算（长度 × 字符集大小），对随机生成的密钥准确，
 * 对人类可读的密码会高估——因此额外给「规律性」提示。
 */
export function assess(plain: string): StrengthResult {
  const s = plain || '';
  const len = s.length;
  const hasLower = /[a-z]/.test(s);
  const hasUpper = /[A-Z]/.test(s);
  const hasDigit = /[0-9]/.test(s);
  const hasSymbol = /[^A-Za-z0-9]/.test(s);
  const lenOk = len >= 16;

  let pool = 0;
  if (hasLower) pool += CHARSET_SIZE.lower;
  if (hasUpper) pool += CHARSET_SIZE.upper;
  if (hasDigit) pool += CHARSET_SIZE.digits;
  if (hasSymbol) pool += CHARSET_SIZE.symbol;
  const entropy = pool > 0 ? Math.round(len * Math.log2(pool)) : 0;

  // 类别数与长度共同决定档位
  const classes = [hasLower, hasUpper, hasDigit, hasSymbol].filter(Boolean).length;
  let score: StrengthResult['score'] = 0;
  if (len >= 6 && classes >= 1) score = 1;
  if (len >= 12 && classes >= 2) score = 2;
  if (len >= 20 && classes >= 3) score = 3;
  if (len >= 32 && classes >= 4) score = 4;
  // 高熵值可以单独把档位推上去（针对纯随机长串）
  if (entropy >= 100) score = 4;
  else if (entropy >= 70) score = Math.max(score, 3) as StrengthResult['score'];

  // 命中已知的极弱模式时强制降档。
  // 这类串的「长度 + 字符集」指标看着不差，但实际熵极低——
  // 只靠字符集估算会给出虚高的分数，必须显式压制。
  const WEAK_PATTERNS: [RegExp, number][] = [
    [/^(.)\1+$/, 0], // 全部同一字符
    [/^(0123|1234|2345|3456|4567|5678|6789|abcd|ABCD|qwer|QWER|asdf|ASDF|zxcv|ZXCV)+$/, 0],
    [/^(password|admin|letmein|welcome|iloveyou|monkey|dragon|sunshine|princess|football)+$/i, 0],
    // 弱词 + 少量数字后缀（admin123 / qwerty2024 这类）
    [/(password|admin|letmein|welcome|iloveyou|monkey|dragon|football|qwerty)/i, 1],
    [/^(.)\1{3,}/, 1], // 4 个以上连续重复
  ];
  for (const [re, cap] of WEAK_PATTERNS) {
    if (re.test(s)) {
      score = Math.min(score, cap as StrengthResult['score']) as StrengthResult['score'];
      break;
    }
  }

  const advice: string[] = [];
  if (!len) advice.push('未填写');
  else {
    if (len < 8) advice.push('长度不足 8 位');
    else if (len < 16) advice.push('建议至少 16 位');
    else if (len < 32) advice.push('建议 32 位以上（多数服务要求 32+）');
    if (classes < 3) advice.push('字符种类偏少，建议混合大小写与数字');
    if (!hasSymbol) advice.push('加入符号可显著提升强度');
    if (/^(.)\1+$/.test(s)) advice.push('全部是同一字符，几乎等于没有强度');
    if (/(0123|1234|abcd|ABCD|qwer|asdf)/.test(s)) advice.push('含常见序列（1234 / abcd / qwer 等），易被猜测');
    if (/password|admin|test|secret|qwerty/i.test(s)) advice.push('含常见弱词，建议替换');
  }
  if (len >= 32 && classes >= 3 && !advice.length) {
    advice.push('强度良好，可用于生产环境');
  }

  const label = ['极弱', '弱', '中', '强', '很强'][score];
  return { score, label, lenOk, hasLower, hasUpper, hasDigit, hasSymbol, advice, entropy };
}

/** 供 UI 显示的强度文案色（对应 CSS 变量） */
export function strengthColor(score: StrengthResult['score']): string {
  return ['var(--danger)', 'var(--danger)', 'var(--caution)', 'var(--ok)', 'var(--ok)'][score];
}
