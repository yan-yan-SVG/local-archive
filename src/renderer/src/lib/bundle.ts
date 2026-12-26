/**
 * 账号包批量解析。
 *
 * 交付场景里的账号文本并不统一：单行三字段、多行标签、CSV/TSV、JSON、
 * otpauth URI 都会出现。这里的原则是「能明确识别的字段才写入」——
 * 不靠位置硬猜密码，避免把备注或恢复码误存成登录密码。
 */

import type { NewResource } from '../../../shared/types';

export interface ParsedAccount {
  username: string;
  password?: string;
  /** API Key / 令牌，前端展示为「密钥」 */
  secretKey?: string;
  totpSecret?: string;
  recoveryCodes?: string;
  balance?: number;
  currency?: string;
  provider?: string;
  planName?: string;
  expiresAt?: number;
  url?: string;
  notes?: string;
  category?: string;
  tags?: string[];
  custom?: Record<string, string>;
  issues?: string[];
  ok: boolean;
  raw: string;
}

type FieldKey =
  | 'username'
  | 'password'
  | 'secretKey'
  | 'totp'
  | 'recovery'
  | 'balance'
  | 'currency'
  | 'provider'
  | 'planName'
  | 'expiresAt'
  | 'url'
  | 'notes'
  | 'category'
  | 'tags';

interface LabelPair {
  key: FieldKey;
  value: string;
  labelStart: number;
  valueStart: number;
}

interface Draft {
  username?: string;
  password?: string;
  secretKey?: string;
  totpSecret?: string;
  recoveryCodes: string[];
  balance?: number;
  currency?: string;
  provider?: string;
  planName?: string;
  expiresAt?: number;
  url?: string;
  notes: string[];
  category?: string;
  tags: string[];
  custom: Record<string, string>;
}

const ALIASES: Array<[string, FieldKey]> = [
  ['账号', 'username'], ['帐号', 'username'], ['用户名', 'username'], ['用户', 'username'],
  ['登录名', 'username'], ['登录账号', 'username'], ['邮箱', 'username'], ['邮箱账号', 'username'],
  ['email', 'username'], ['e-mail', 'username'], ['mail', 'username'], ['account', 'username'],
  ['username', 'username'], ['user', 'username'], ['login', 'username'], ['loginname', 'username'],
  ['密码', 'password'], ['登录密码', 'password'], ['口令', 'password'], ['password', 'password'],
  ['passwd', 'password'], ['pwd', 'password'], ['pass', 'password'],
  // 「密钥」在交付文本里通常指 API Key（sk-…）；只有值长得像 Base32 种子时才归 2FA
  ['密钥', 'secretKey'], ['密钥值', 'secretKey'], ['api密钥', 'secretKey'], ['apikey', 'secretKey'],
  ['key', 'secretKey'], ['secretkey', 'secretKey'], ['token', 'secretKey'], ['令牌', 'secretKey'],
  ['访问密钥', 'secretKey'], ['sk', 'secretKey'],
  ['2fa', 'totp'], ['2fa密钥', 'totp'], ['二步验证', 'totp'], ['二次验证', 'totp'],
  ['totp', 'totp'], ['totpsecret', 'totp'], ['otp', 'totp'], ['otpsecret', 'totp'],
  ['secret', 'totp'], ['seed', 'totp'], ['动态码', 'totp'],
  ['验证码', 'totp'], ['认证密钥', 'totp'], ['authenticator', 'totp'],
  ['恢复码', 'recovery'], ['备用码', 'recovery'], ['恢复代码', 'recovery'], ['备用代码', 'recovery'],
  ['recoverycodes', 'recovery'], ['recoverycode', 'recovery'], ['recovery', 'recovery'],
  ['backupcodes', 'recovery'], ['backupcode', 'recovery'], ['backup', 'recovery'],
  ['余额', 'balance'], ['剩余额度', 'balance'], ['可用余额', 'balance'], ['金额', 'balance'],
  ['balance', 'balance'], ['credit', 'balance'], ['credits', 'balance'],
  ['币种', 'currency'], ['货币', 'currency'], ['currency', 'currency'],
  ['服务商', 'provider'], ['平台', 'provider'], ['供应商', 'provider'], ['商户', 'provider'],
  ['provider', 'provider'], ['issuer', 'provider'],
  ['套餐', 'planName'], ['会员', 'planName'], ['套餐名称', 'planName'], ['plan', 'planName'],
  ['planname', 'planName'], ['subscription', 'planName'],
  ['到期', 'expiresAt'], ['过期', 'expiresAt'], ['到期时间', 'expiresAt'], ['过期时间', 'expiresAt'],
  ['expires', 'expiresAt'], ['expiresat', 'expiresAt'], ['expiry', 'expiresAt'],
  ['网址', 'url'], ['网站', 'url'], ['登录地址', 'url'], ['链接', 'url'], ['地址', 'url'],
  ['url', 'url'], ['website', 'url'], ['site', 'url'], ['link', 'url'], ['homepage', 'url'],
  ['备注', 'notes'], ['说明', 'notes'], ['注释', 'notes'], ['note', 'notes'], ['notes', 'notes'],
  ['remark', 'notes'], ['remarks', 'notes'], ['memo', 'notes'], ['comment', 'notes'],
  ['分类', 'category'], ['类别', 'category'], ['分组', 'category'], ['category', 'category'],
  ['group', 'category'],
  ['标签', 'tags'], ['tags', 'tags'], ['tag', 'tags'], ['labels', 'tags'], ['label', 'tags'],
];

function normalizeLabel(s: string): string {
  return s.replace(/^\uFEFF/, '').trim().toLowerCase()
    .replace(/[\s_\-/\\（）()[\]:：=,，;；.]/g, '');
}

const LABEL_LOOKUP = new Map<string, FieldKey>(
  ALIASES.map(([term, key]) => [normalizeLabel(term), key]),
);

function fieldForLabel(label: string): FieldKey | undefined {
  return LABEL_LOOKUP.get(normalizeLabel(label));
}

const SCAN_TERMS = Array.from(
  new Map(ALIASES.map(([term, key]) => [term.toLowerCase(), key])).entries(),
).sort((a, b) => b[0].length - a[0].length);
const SCAN_SOURCE = SCAN_TERMS
  .map(([term]) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  .join('|');
const PAIR_SCAN = new RegExp(`(^|[\\s,，;；|/])((?:${SCAN_SOURCE}))\\s*[:：=]\\s*`, 'gi');
const STRONG_HEADERS = new Set(
  ['账号', '帐号', '用户名', '邮箱', 'email', 'account', 'username', 'password', 'pwd',
    '密码', '2fa', 'totp', 'otp', 'secret', '密钥', 'key', 'apikey', 'token', 'secretValue',
    'balance', '余额', 'recovery', '恢复码']
    .map(normalizeLabel),
);

/** 分隔符候选。单个 '-' 不算分隔符，密码里的连字符很常见。 */
const SEP = /\s*[-_—|]{2,}\s*|\s*\|\s*|\s*[;；]\s*|\t+|\s{2,}/;

function looksLikeTotpSeed(s: string): boolean {
  const t = s.trim();
  if (/[a-z]/.test(t)) return false;
  const compact = t.replace(/[\s=-]/g, '');
  return /^[A-Z2-7]{16,64}$/.test(compact);
}

function normalizeSeed(s: string): string {
  return s.trim().replace(/[\s=-]/g, '').toUpperCase();
}

/** 常见 API Key 前缀 */
const KEY_PREFIX = /^(?:sk|pk|rk|ak|ghp|gho|ghu|glpat|github_pat|xox[abposr]|aiza|bearer|key|token)[-_]/i;

/**
 * 是不是一把 API Key（交付文本第三段常见的 sk-…）。
 *
 * 判据保守：纯大写 Base32 归 2FA；其余要么命中常见前缀，要么够长且
 * 字母数字混排。这样「Qwebnm2006.」这类登录密码不会被误当成密钥。
 */
function looksLikeSecretKey(s: string): boolean {
  const t = s.trim();
  if (t.length < 12 || /\s/.test(t)) return false;
  if (looksLikeTotpSeed(t)) return false;
  if (KEY_PREFIX.test(t)) return true;
  if (t.length >= 32 && /^[A-Za-z0-9]+$/.test(t)) return true;
  return t.length >= 24 && /[a-z]/.test(t) && /\d/.test(t) && /[-_.]/.test(t);
}

function amountNumber(raw: string): number {
  return Number(raw.replace(/,/g, ''));
}

/** 提取余额：支持元/¥/RMB、$/USD、€/EUR、£/GBP、HK$/HKD 等常见写法。 */
function extractBalance(line: string): { balance?: number; currency?: string } {
  const n = '([0-9]+(?:[.,][0-9]+)?)';
  const patterns: Array<[string, RegExp]> = [
    ['HKD', new RegExp(`(?:HK\\$|HKD|港币|港元)\\s*${n}|${n}\\s*(?:HKD|港币|港元)`, 'i')],
    ['CNY', new RegExp(`(?:¥|￥|人民币|RMB|CNY)\\s*${n}|${n}\\s*(?:元|块|人民币|RMB|CNY)`, 'i')],
    ['USD', new RegExp(`(?:US\\$|USD|美元|美金|\\$)\\s*${n}|${n}\\s*(?:USD|美元|美金|\\$)`, 'i')],
    ['EUR', new RegExp(`(?:EUR|欧元|€)\\s*${n}|${n}\\s*(?:EUR|欧元|€)`, 'i')],
    ['GBP', new RegExp(`(?:GBP|英镑|£)\\s*${n}|${n}\\s*(?:GBP|英镑|£)`, 'i')],
    ['JPY', new RegExp(`(?:JPY|日元|円)\\s*${n}|${n}\\s*(?:JPY|日元|円)`, 'i')],
  ];
  for (const [currency, re] of patterns) {
    const m = line.match(re);
    if (m) {
      const raw = m[1] ?? m[2];
      if (raw) return { balance: amountNumber(raw), currency };
    }
  }
  const code = line.match(new RegExp(`\\b([A-Z]{3})\\s*${n}\\b|\\b${n}\\s*([A-Z]{3})\\b`, 'i'));
  if (code) {
    const raw = code[2] ?? code[3];
    const cur = (code[1] ?? code[4] ?? '').toUpperCase();
    if (raw && cur) return { balance: amountNumber(raw), currency: cur };
  }
  if (/(余额|还有|剩余|可用)/.test(line)) {
    const bare = line.match(new RegExp(`(?:余额|还有|剩余|可用)\\s*${n}`));
    if (bare) return { balance: amountNumber(bare[1]) };
  }
  return {};
}

function parseBalanceValue(value: string): { balance?: number; currency?: string } {
  const hit = extractBalance(value);
  if (hit.balance !== undefined) return hit;
  const bare = value.trim().match(/^([0-9]+(?:[.,][0-9]+)?)$/);
  return bare ? { balance: amountNumber(bare[1]) } : {};
}

/** 段内是否带明确的金额/币种标记，如「24元」「$9.5」「31 CNY」。 */
const CURRENCY_MARKER = /(元|块|¥|￥|\$|USD|CNY|RMB|EUR|GBP|JPY|HKD|港币|港元|美元|美金|欧元|英镑|日元)/i;

/**
 * 四段式「账号----密码----密钥----余额」里末段是否算余额。
 *
 * 带币种标记的直接认；纯数字则在密码已经占位之后才认——否则纯数字密码
 * （很常见）会被当成余额吞掉，账号就丢了登录密码。
 */
function looksLikeBalanceSegment(segment: string, passwordTaken: boolean): boolean {
  const s = segment.trim();
  if (!s || s.length > 24) return false;
  if (CURRENCY_MARKER.test(s)) return true;
  return passwordTaken && /^\d+(?:[.,]\d+)?$/.test(s);
}

function normalizeCurrency(value: string): string | undefined {
  const raw = value.trim().toUpperCase();
  const symbols: Record<string, string> = {
    '￥': 'CNY', '¥': 'CNY', '元': 'CNY', '人民币': 'CNY',
    '$': 'USD', 'US$': 'USD', '美元': 'USD', '美金': 'USD',
    '€': 'EUR', '欧元': 'EUR', '£': 'GBP', '英镑': 'GBP',
    'HK$': 'HKD', '港币': 'HKD', '港元': 'HKD', 'JPY': 'JPY',
  };
  if (symbols[raw]) return symbols[raw];
  const code = raw.match(/\b[A-Z]{3}\b/);
  return code?.[0];
}

function parseExpiry(value: string | number): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value > 1e12 ? value : value > 1e9 ? value * 1000 : value;
  }
  const s = String(value).trim();
  if (/^\d+$/.test(s)) return parseExpiry(Number(s));
  const ms = Date.parse(s.replace(/[./]/g, '-'));
  return Number.isNaN(ms) ? undefined : ms;
}

function splitTags(value: string): string[] {
  return value.split(/[,，;；、|]+/).map((s) => s.trim().replace(/^#/, '')).filter(Boolean);
}

function splitRecovery(value: string): string[] {
  return value.split(/[,，;；、\n]+/).map((s) => s.trim()).filter(Boolean);
}

function normalizeAccountKey(value: string): string {
  return value.trim().toLowerCase();
}

/** 从「账号还有 24 元」「账号对应的平台还有 31 元」里取出账号与服务商。 */
function extractBalanceSubject(line: string): { subject?: string; provider?: string } {
  const cleaned = line.trim();
  const marker = cleaned.match(/^\s*([^\s,，;；|]{2,80}?)\s*(?:对应(?:的)?|还有|余额|剩余|可用)/i);
  let subject = marker?.[1];
  if (!subject) {
    subject = cleaned.match(/[\w.+-]+@[\w.-]+(?:\.[\w.-]+)+/)?.[0];
  }
  if (subject) {
    subject = subject.replace(/^(?:账号|帐号|用户名|邮箱|email|user|username)\s*[:：=]\s*/i, '').trim();
  }
  const provider = cleaned.match(/(?:对应(?:的)?)\s*([^\s,，;；|]{1,40}?)\s*(?:还有|余额|剩余|可用)/i)?.[1];
  return { subject: subject || undefined, provider: provider?.replace(/的$/, '').trim() || undefined };
}

function splitLegacyParts(value: string): string[] {
  return value.split(SEP).map((p) => p.trim()).filter(Boolean);
}

function isLikelyUsername(value: string): boolean {
  const v = value.trim();
  return v.length >= 2 && v.length <= 80 && !/[\s:：,，;；|=]/.test(v);
}

function isLikelyPassword(value: string): boolean {
  const v = value.trim();
  return v.length > 0 && v.length <= 128 && !/^(还有|余额|剩余|可用|元|美元|人民币)$/.test(v);
}

function parseSpaceSeparated(line: string): ParsedAccount | null {
  let tokens = line.trim().split(/\s+/).filter(Boolean);
  if (tokens.length < 2) return null;
  if (tokens.some((t) => /^(还有|余额|剩余|可用)$/.test(t))) return null;

  // 末尾带金额（user pass seed 24元 / user pass 24）时先摘掉，剩下按三段处理
  let balance: number | undefined;
  let currency: string | undefined;
  if (tokens.length >= 3 && looksLikeBalanceSegment(tokens[tokens.length - 1], true)) {
    const amount = parseBalanceValue(tokens[tokens.length - 1]);
    if (amount.balance !== undefined) {
      balance = amount.balance;
      currency = amount.currency;
      tokens = tokens.slice(0, -1);
    }
  }

  const last = tokens[tokens.length - 1];
  if (looksLikeTotpSeed(last)) {
    const username = tokens[0];
    if (!isLikelyUsername(username)) return null;
    const password = tokens.length > 2 ? tokens.slice(1, -1).join(' ') : undefined;
    return {
      username,
      password,
      totpSecret: normalizeSeed(last),
      balance,
      currency,
      ok: Boolean(password || last),
      raw: line,
    };
  }
  if (tokens.length === 2 && isLikelyUsername(tokens[0]) && isLikelyPassword(tokens[1])) {
    return { username: tokens[0], password: tokens[1], balance, currency, ok: true, raw: line };
  }
  return null;
}

function emptyDraft(): Draft {
  return { recoveryCodes: [], notes: [], tags: [], custom: {} };
}

function setDraftField(draft: Draft, key: FieldKey, rawValue: string): void {
  const value = rawValue.trim();
  if (!value) return;
  switch (key) {
    case 'username':
      if (!draft.username) draft.username = value.replace(/^(?:账号|帐号|用户名|邮箱|email|user|username)\s*[:：=]\s*/i, '').trim();
      break;
    case 'password':
      if (!draft.password) draft.password = value;
      break;
    case 'secretKey': {
      // 同一个「密钥」标签既可能写 API Key，也可能写 2FA 种子，按值形态分流
      if (looksLikeTotpSeed(value)) draft.totpSecret = normalizeSeed(value);
      else if (!draft.secretKey) draft.secretKey = value;
      break;
    }
    case 'totp':
      draft.totpSecret = normalizeSeed(value);
      break;
    case 'recovery':
      draft.recoveryCodes.push(...splitRecovery(value));
      break;
    case 'balance': {
      const parsed = parseBalanceValue(value);
      if (parsed.balance !== undefined) draft.balance = parsed.balance;
      if (parsed.currency) draft.currency = parsed.currency;
      break;
    }
    case 'currency':
      draft.currency = normalizeCurrency(value);
      break;
    case 'provider':
      draft.provider = value;
      break;
    case 'planName':
      draft.planName = value;
      break;
    case 'expiresAt': {
      const date = parseExpiry(value);
      if (date !== undefined) draft.expiresAt = date;
      break;
    }
    case 'url':
      draft.url = value;
      break;
    case 'notes':
      draft.notes.push(value);
      break;
    case 'category':
      draft.category = value;
      break;
    case 'tags':
      draft.tags.push(...splitTags(value));
      break;
  }
}

function draftToAccount(draft: Draft, raw: string): ParsedAccount | null {
  const username = draft.username?.trim();
  if (!username) return null;
  const tags = Array.from(new Set(draft.tags.map((t) => t.trim()).filter(Boolean)));
  const notes = draft.notes.filter(Boolean).join('\n').trim();
  const customEntries = Object.entries(draft.custom).filter(([, v]) => v.trim());
  const issues: string[] = [];
  if (!draft.password && !draft.totpSecret && !draft.secretKey) issues.push('缺少密码或密钥');
  if (draft.totpSecret && !looksLikeTotpSeed(draft.totpSecret)) issues.push('2FA 种子格式可能不正确');
  return {
    username,
    password: draft.password,
    secretKey: draft.secretKey,
    totpSecret: draft.totpSecret,
    recoveryCodes: draft.recoveryCodes.length ? draft.recoveryCodes.join('\n') : undefined,
    balance: draft.balance,
    currency: draft.currency,
    provider: draft.provider,
    planName: draft.planName,
    expiresAt: draft.expiresAt,
    url: draft.url,
    notes: notes || undefined,
    category: draft.category,
    tags: tags.length ? tags : undefined,
    custom: customEntries.length ? Object.fromEntries(customEntries) : undefined,
    issues: issues.length ? issues : undefined,
    ok: Boolean(username && (draft.password || draft.totpSecret || draft.secretKey)),
    raw,
  };
}

function mergeAccountIntoDraft(draft: Draft, account: ParsedAccount): void {
  if (!draft.username) draft.username = account.username;
  if (!draft.password) draft.password = account.password;
  if (!draft.secretKey) draft.secretKey = account.secretKey;
  if (!draft.totpSecret) draft.totpSecret = account.totpSecret;
  if (draft.balance === undefined) draft.balance = account.balance;
  if (!draft.currency) draft.currency = account.currency;
  if (!draft.provider) draft.provider = account.provider;
}

function parseLabeledPairs(line: string): LabelPair[] {
  PAIR_SCAN.lastIndex = 0;
  const matches: Array<{ key: FieldKey; labelStart: number; valueStart: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = PAIR_SCAN.exec(line))) {
    const label = m[2];
    const key = fieldForLabel(label);
    if (!key) continue;
    matches.push({
      key,
      labelStart: m.index + (m[1]?.length ?? 0),
      valueStart: m.index + m[0].length,
    });
  }
  return matches.map((hit, i) => {
    const end = matches[i + 1]?.labelStart ?? line.length;
    return { ...hit, value: line.slice(hit.valueStart, end).trim().replace(/[,，;；|]+$/, '').trim() };
  });
}

function extractTotpUri(line: string): { raw: string; username?: string; provider?: string; secret: string } | null {
  const m = line.match(/otpauth:\/\/[^\s]+/i);
  if (!m) return null;
  try {
    const url = new URL(m[0]);
    const secret = url.searchParams.get('secret')?.replace(/\s/g, '').toUpperCase();
    if (!secret) return null;
    const label = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
    const colon = label.lastIndexOf(':');
    const labelIssuer = colon >= 0 ? label.slice(0, colon).trim() : '';
    const username = colon >= 0 ? label.slice(colon + 1).trim() : label.trim();
    const issuer = (url.searchParams.get('issuer') || labelIssuer).trim();
    return { raw: m[0], username: username || undefined, provider: issuer || undefined, secret };
  } catch {
    return null;
  }
}

function parseLegacyLine(line: string, rawLine = line): ParsedAccount | null {
  let cleaned = line.trim();
  if (!cleaned) return null;
  const labeled = cleaned.match(/^([^:：=]{1,24})\s*[:：=]\s*(.*)$/);
  if (labeled && fieldForLabel(labeled[1])) cleaned = labeled[2].trim();
  if (!cleaned) return null;

  const balance = extractBalance(line);
  const subject = extractBalanceSubject(line);
  const parts = splitLegacyParts(cleaned);

  if (parts.length <= 1) {
    const spaced = parseSpaceSeparated(cleaned);
    if (spaced) {
      return {
        ...spaced,
        balance: balance.balance ?? spaced.balance,
        currency: balance.currency ?? spaced.currency,
        provider: subject.provider,
        raw: rawLine,
      };
    }
    const email = cleaned.match(/[\w.+-]+@[\w.-]+(?:\.[\w.-]+)+/)?.[0];
    const candidate = subject.subject ?? email ??
      cleaned.replace(/\s*(?:还有|余额|剩余|可用).*$/i, '').trim();
    if (!candidate) return null;
    return {
      username: candidate,
      balance: balance.balance,
      currency: balance.currency,
      provider: subject.provider,
      ok: false,
      raw: rawLine,
    };
  }

  const username = parts[0];
  if (!username) return null;
  let password: string | undefined;
  let secretKey: string | undefined;
  let totpSecret: string | undefined;
  // 整行扫描出的余额先占位，段内余额只在还没识别到时补齐
  let segmentBalance: { balance?: number; currency?: string } = {
    balance: balance.balance,
    currency: balance.currency,
  };
  const recovery: string[] = [];
  for (let i = 1; i < parts.length; i++) {
    const segment = parts[i];
    if (!totpSecret && looksLikeTotpSeed(segment)) {
      totpSecret = normalizeSeed(segment);
      continue;
    }
    if (looksLikeBalanceSegment(segment, Boolean(password))) {
      const parsed = parseBalanceValue(segment);
      if (parsed.balance !== undefined) {
        if (segmentBalance.balance === undefined) segmentBalance = parsed;
        // 整行已经认出这笔余额时，这里只负责跳过，别把它当恢复码
        continue;
      }
    }
    if (!password) password = segment;
    else if (!secretKey && looksLikeSecretKey(segment)) secretKey = segment;
    else recovery.push(segment);
  }
  return {
    username,
    password,
    secretKey,
    totpSecret,
    recoveryCodes: recovery.length ? recovery.join('\n') : undefined,
    balance: segmentBalance.balance,
    currency: segmentBalance.currency,
    provider: subject.provider,
    ok: Boolean(username && (password || totpSecret || secretKey)),
    raw: rawLine,
  };
}

function parseLines(input: string): ParsedAccount[] {
  const out: ParsedAccount[] = [];
  let draft: Draft | null = null;
  let rawLines: string[] = [];
  const flush = () => {
    if (draft) {
      const account = draftToAccount(draft, rawLines.join('\n'));
      if (account) out.push(account);
    }
    draft = null;
    rawLines = [];
  };

  for (const rawLine of input.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) { flush(); continue; }

    const otp = extractTotpUri(line);
    if (otp) {
      const prefix = line.replace(otp.raw, '').replace(/^[\s,，;；|]+|[\s,，;；|]+$/g, '').trim();
      const prefixAccount = prefix ? parseLegacyLine(prefix, prefix) : null;
      if (draft) {
        setDraftField(draft, 'totp', otp.secret);
        if (!draft.username && (prefixAccount?.username || otp.username)) draft.username = prefixAccount?.username || otp.username;
        if (!draft.provider) draft.provider = otp.provider;
        rawLines.push(line);
        continue;
      }
      if (prefixAccount) {
        out.push({
          ...prefixAccount,
          totpSecret: otp.secret,
          provider: prefixAccount.provider || otp.provider,
          ok: Boolean(prefixAccount.username && (prefixAccount.password || otp.secret)),
          raw: line,
        });
      } else if (otp.username) {
        out.push({
          username: otp.username,
          totpSecret: otp.secret,
          provider: otp.provider,
          ok: true,
          raw: line,
        });
      }
      continue;
    }

    const pairs = parseLabeledPairs(line);
    if (pairs.length > 0) {
      const first = pairs[0];
      const prefix = line.slice(0, first.labelStart).trim().replace(/[,，;；|/]+$/, '').trim();
      const compoundPassword = pairs.length === 1 && first.key === 'password' &&
        (splitLegacyParts(first.value).length > 1 || /@/.test(first.value.split(/\s+/)[0] ?? ''));
      if (compoundPassword) {
        flush();
        const account = parseLegacyLine(first.value, line);
        if (account) out.push(account);
        continue;
      }
      if (pairs.some((p) => p.key === 'username') && draft?.username) flush();
      if (!draft) draft = emptyDraft();
      if (prefix) {
        const prefixAccount = parseLegacyLine(prefix, prefix);
        if (prefixAccount) mergeAccountIntoDraft(draft, prefixAccount);
        else if (!draft.username && isLikelyUsername(prefix)) draft.username = prefix;
      }
      for (const pair of pairs) setDraftField(draft, pair.key, pair.value);
      rawLines.push(line);
      continue;
    }

    if (draft && !draft.username) {
      const maybeName = extractBalanceSubject(line).subject ?? line.match(/[\w.+-]+@[\w.-]+(?:\.[\w.-]+)+/)?.[0];
      if (maybeName && isLikelyUsername(maybeName) && splitLegacyParts(line).length <= 1) {
        draft.username = maybeName;
        rawLines.push(line);
        continue;
      }
    }

    const hasSeparator = splitLegacyParts(line).length > 1;
    if (draft && (!hasSeparator || !isLikelyUsername(line.split(SEP)[0] ?? ''))) {
      if (draft.username) {
        draft.notes.push(line);
        rawLines.push(line);
        continue;
      }
    }
    flush();
    const account = parseLegacyLine(line, line);
    if (account) out.push(account);
  }
  flush();
  return out;
}

function getObjectField(obj: Record<string, unknown>, key: FieldKey): unknown {
  for (const [k, v] of Object.entries(obj)) {
    // `secret` / `credential` 这类键既可能是字段值，也可能是嵌套容器。
    // 这里是直接字段扫描，跳过普通对象；嵌套内容由 firstField() 继续下钻。
    if (v && typeof v === 'object' && !Array.isArray(v)) continue;
    if (fieldForLabel(k) === key && v !== undefined && v !== null && v !== '') return v;
  }
  return undefined;
}

function firstField(obj: Record<string, unknown>, key: FieldKey): unknown {
  const direct = getObjectField(obj, key);
  if (direct !== undefined) return direct;
  for (const nestedName of ['credential', 'secret', 'account', 'login']) {
    const nested = obj[nestedName];
    if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
      const hit = getObjectField(nested as Record<string, unknown>, key);
      if (hit !== undefined) return hit;
    }
  }
  return undefined;
}

function asString(v: unknown): string {
  if (Array.isArray(v)) return v.map(asString).filter(Boolean).join(', ');
  if (v === undefined || v === null) return '';
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
}

function jsonRecordToAccount(record: Record<string, unknown>, fallbackName?: string): ParsedAccount | null {
  const draft = emptyDraft();
  const username = asString(firstField(record, 'username')) || fallbackName || '';
  if (!username) return null;
  const direct: Array<[FieldKey, unknown]> = [
    ['username', username], ['password', firstField(record, 'password')],
    ['secretKey', firstField(record, 'secretKey')],
    ['totp', firstField(record, 'totp')], ['recovery', firstField(record, 'recovery')],
    ['balance', firstField(record, 'balance')], ['currency', firstField(record, 'currency')],
    ['provider', firstField(record, 'provider')], ['planName', firstField(record, 'planName')],
    ['expiresAt', firstField(record, 'expiresAt')], ['url', firstField(record, 'url')],
    ['notes', firstField(record, 'notes')], ['category', firstField(record, 'category')],
    ['tags', firstField(record, 'tags')],
  ];
  for (const [key, value] of direct) setDraftField(draft, key, asString(value));
  const raw = JSON.stringify(record);
  return draftToAccount(draft, raw);
}

function parseJsonInput(input: string): ParsedAccount[] | null {
  const text = input.trim();
  if (!/^[\[{]/.test(text)) return null;
  let root: unknown;
  try { root = JSON.parse(text); } catch { return null; }
  let rows: Array<{ record: Record<string, unknown>; name?: string }> = [];
  if (Array.isArray(root)) {
    rows = root.filter((v) => v && typeof v === 'object')
      .map((record) => ({ record: record as Record<string, unknown> }));
  } else if (root && typeof root === 'object') {
    const obj = root as Record<string, unknown>;
    const list = ['accounts', 'data', 'items', 'list'].map((k) => obj[k]).find(Array.isArray);
    if (Array.isArray(list)) {
      rows = list.filter((v) => v && typeof v === 'object')
        .map((record) => ({ record: record as Record<string, unknown> }));
    } else if (firstField(obj, 'username') !== undefined) {
      rows = [{ record: obj }];
    } else if (Object.values(obj).every((v) => v && typeof v === 'object' && !Array.isArray(v))) {
      rows = Object.entries(obj).map(([name, record]) => ({
        record: record as Record<string, unknown>, name,
      }));
    }
  }
  if (!rows.length) return null;
  return rows.map(({ record, name }) => jsonRecordToAccount(record, name)).filter(Boolean) as ParsedAccount[];
}

function parseDelimitedRecords(text: string, delimiter: string): string[][] {
  const records: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
      continue;
    }
    if (ch === '"' && cell.length === 0) quoted = true;
    else if (ch === delimiter) { row.push(cell.trim()); cell = ''; }
    else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some(Boolean)) records.push(row);
      row = [];
      cell = '';
    } else if (ch !== '\r') cell += ch;
  }
  row.push(cell.trim());
  if (row.some(Boolean)) records.push(row);
  return records;
}

function parseTableInput(input: string): ParsedAccount[] | null {
  const firstLine = input.split(/\r?\n/).find((l) => l.trim());
  if (!firstLine) return null;
  for (const delimiter of ['\t', ',', ';', '|']) {
    if (!firstLine.includes(delimiter)) continue;
    const header = parseDelimitedRecords(firstLine, delimiter)[0] ?? [];
    if (header.length < 2) continue;
    const keys = header.map((h) => fieldForLabel(h));
    if (!keys.includes('username')) continue;
    if (keys.filter(Boolean).length < 2) continue;
    const strong = header.filter((h) => STRONG_HEADERS.has(normalizeLabel(h))).length;
    if (strong === 0) continue;
    const records = parseDelimitedRecords(input, delimiter);
    if (records.length < 2) return null;
    const out: ParsedAccount[] = [];
    for (const row of records.slice(1)) {
      const draft = emptyDraft();
      row.forEach((value, i) => {
        if (!value) return;
        const key = keys[i];
        if (key) setDraftField(draft, key, value);
        else if (header[i]) draft.custom[header[i]] = value;
      });
      const account = draftToAccount(draft, row.join(delimiter));
      if (account) out.push(account);
    }
    return out;
  }
  return null;
}

/**
 * 解析一段文本为账号数组。自动识别 JSON、CSV/TSV、多行标签块、otpauth
 * 以及传统的 user----pass----seed 单行格式。
 */
export function parseAccountBundle(input: string): ParsedAccount[] {
  const text = (input || '').replace(/^\uFEFF/, '');
  if (!text.trim()) return [];
  const json = parseJsonInput(text);
  if (json) return json;
  const table = parseTableInput(text);
  if (table) return table;
  return parseLines(text);
}

export function formatForDelivery(a: ParsedAccount): string {
  // 第三段交付的是「密钥」：优先 API Key，其次 2FA 种子
  return [a.username, a.password ?? '', a.secretKey ?? a.totpSecret ?? ''].join('----');
}

export function formatBundleForDelivery(list: ParsedAccount[]): string {
  return list.map(formatForDelivery).join('\n');
}

export interface BatchImportDefaults {
  provider?: string;
  category?: string;
  tags?: string;
}

/**
 * 把解析结果转成真正的资源写入载荷。
 *
 * 恢复码只进入加密的 secret.recoveryCodes，不再同时写进明文的 notes；
 * 余额、套餐与到期时间进入 credential，方便看板直接聚合。
 */
export function buildBatchImportPayload(
  account: ParsedAccount,
  defaults: BatchImportDefaults = {},
): NewResource {
  const resolvedProvider = defaults.provider?.trim() || account.provider || 'custom';
  const resolvedCategory = defaults.category?.trim() || account.category || '账号凭证';
  const tags = Array.from(new Set([
    ...splitTags(defaults.tags ?? ''),
    ...(resolvedProvider !== 'custom' ? [resolvedProvider] : []),
    ...(account.tags ?? []),
    ...(account.totpSecret ? ['2FA'] : []),
  ]));
  const description = [
    account.balance !== undefined ? `余额 ${account.balance}${account.currency ?? ''}` : '',
    account.planName ? `套餐 ${account.planName}` : '',
  ].filter(Boolean).join(' · ');

  return {
    title: account.username,
    kind: 'secret',
    category: resolvedCategory,
    tags,
    favorite: false,
    custom: account.custom ?? {},
    url: account.url ?? '',
    description,
    notes: account.notes ?? '',
    credential: {
      provider: resolvedProvider,
      username: account.username,
      balance: account.balance,
      currency: account.currency,
      planName: account.planName,
      expiresAt: account.expiresAt,
    },
    secret: {
      password: account.password,
      // 「密钥」写进 API Key 字段，列表、详情页与生成器都能直接识别
      secretValue: account.secretKey,
      totpSecret: account.totpSecret,
      recoveryCodes: account.recoveryCodes,
    },
    source: 'import',
  };
}

/** 解析余额行并按账号合并；支持「账号对应平台还有 X 元」和独立币种行。 */
export function mergeBalanceLines(
  accounts: ParsedAccount[],
  balanceText: string,
): ParsedAccount[] {
  const map = new Map<string, { balance?: number; currency?: string; provider?: string }>();
  for (const line of balanceText.split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    const balance = extractBalance(t);
    if (balance.balance === undefined) continue;
    const { subject, provider } = extractBalanceSubject(t);
    if (!subject) continue;
    map.set(normalizeAccountKey(subject), { ...balance, provider });
  }
  if (map.size === 0) return accounts;
  return accounts.map((account) => {
    const hit = map.get(normalizeAccountKey(account.username));
    if (!hit) return account;
    return {
      ...account,
      balance: hit.balance,
      currency: hit.currency,
      provider: account.provider || hit.provider,
    };
  });
}
