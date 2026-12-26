/**
 * TOTP（RFC 6238）动态验证码计算。
 *
 * 为什么放在渲染进程：
 *   TOTP 种子本身已是敏感数据，但它已随密码一起加密落盘。
 *   这里只做纯计算，不做 IO，因此无需经过主进程——
 *   减少一次 IPC，也就少一个可能被日志记录的环节。
 *
 * 安全约定：
 *  - 计算结果（6 位码）只在内存中存在，不写盘、不打日志
 *  - 种子从仓库层按需解密，不预加载到列表数据结构
 *
 * 参考实现：
 *  - RFC 4226（HOTP）动态截断
 *  - RFC 6238（TOTP）时间步长 30 秒
 *  - RFC 4648（Base32）种子解码
 */

/** 时间步长（秒），RFC 6238 建议 30 */
export const TOTP_PERIOD = 30;
/** 验证码位数 */
export const TOTP_DIGITS = 6;

/** Base32 字母表（RFC 4648，去掉填充 '='） */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/**
 * Base32 解码为字节数组。
 *
 * 严格按 RFC 4648 解码，不做任何字符替换——
 * Base32 字母表是 A-Z 与 2-7，其中的 O 与 I 都是合法字符
 * （常见混淆是 Base64/Base58 语境下的 0 与 1）。
 *
 * 用户手工粘贴时的容错（去空格、去连字符、去 = 填充、转小写）
 * 属于输入清洗，由 normalizeSeed() 负责，不混进这里。
 */
export function base32Decode(input: string): Uint8Array {
  const s = (input || '').toUpperCase().replace(/=+$/, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of s) {
    const idx = B32.indexOf(ch);
    // 跳过非法字符：手工输入种子时难免混入杂字符
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

/**
 * 种子输入清洗。仅用于用户手输场景。
 * - 去掉空格、连字符与 = 填充（很多 App 会分组显示）
 * - 转大写
 *
 * 不做形近字符替换（O→0、I/l→1）：Base32 字母表是 A-Z 与 2-7，
 * O 与 I 本身就是合法字符，替换会破坏真实种子——
 * 这类纠错交由 validateTotpSeed 给出提示，让用户自己决定。
 */
export function normalizeSeed(input: string): string {
  return (input || '').toUpperCase().replace(/[\s=-]/g, '');
}

/** Base32 编码（用于生成二维码链接时拼 seed） */
export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

/**
 * HMAC-SHA1。
 *
 * 注意：Node 的 crypto 与浏览器的 SubtleCrypto 都可用，但为了在渲染进程
 * 同步调用（UI 需要每帧刷新倒计时），这里用纯 JS 实现——
 * HMAC-SHA1 每次只算 20 字节，开销可以忽略。
 */
function hmacSha1(key: Uint8Array, message: Uint8Array): Uint8Array {
  const BLOCK = 64;
  // 密钥超过 block 长度时先做一次 SHA1 压缩
  let k = key;
  if (k.length > BLOCK) k = sha1(k);

  const padded = new Uint8Array(BLOCK);
  padded.set(k);

  const oKey = new Uint8Array(BLOCK);
  const iKey = new Uint8Array(BLOCK);
  for (let i = 0; i < BLOCK; i++) {
    oKey[i] = padded[i] ^ 0x5c;
    iKey[i] = padded[i] ^ 0x36;
  }

  const inner = sha1(concat(iKey, message));
  return sha1(concat(oKey, inner));
}

function concat(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

/** SHA-1，返回 20 字节 */
function sha1(data: Uint8Array): Uint8Array {
  const ml = data.length * 8;
  // 填充：追加 0x80，补零到 56 (mod 64)，再补 8 字节消息长度（大端 64 位）
  // 总长度向上取整到 64 的倍数。
  // 注意：不能写成 ((n+8)>>6<<6)+64 —— 那会在 len=56/120 时多分配一整块，
  // 产生 64 字节全零，哈希结果就错了。
  const paddedLen = Math.ceil((data.length + 9) / 64) * 64;
  const withPad = new Uint8Array(paddedLen);
  withPad.set(data);
  withPad[data.length] = 0x80;
  const dv = new DataView(withPad.buffer);
  // 消息比特长度：低 32 位放最后 4 字节，高 32 位放前 4 字节（此处恒为 0）
  dv.setUint32(withPad.length - 8, Math.floor(ml / 0x100000000), false);
  dv.setUint32(withPad.length - 4, ml >>> 0, false);

  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;

  const w = new Uint32Array(80);
  for (let off = 0; off < withPad.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
    for (let i = 16; i < 80; i++) {
      const n = w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16];
      w[i] = (n << 1) | (n >>> 31);
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4;
    for (let i = 0; i < 80; i++) {
      let f: number, k: number;
      if (i < 20) { f = (b & c) | (~b & d); k = 0x5a827999; }
      else if (i < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
      else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
      else { f = b ^ c ^ d; k = 0xca62c1d6; }
      const t = (((a << 5) | (a >>> 27)) + f + e + k + w[i]) >>> 0;
      e = d; d = c;
      c = ((b << 30) | (b >>> 2)) >>> 0;
      b = a; a = t;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
  }

  const out = new Uint8Array(20);
  const ov = new DataView(out.buffer);
  ov.setUint32(0, h0, false);
  ov.setUint32(4, h1, false);
  ov.setUint32(8, h2, false);
  ov.setUint32(12, h3, false);
  ov.setUint32(16, h4, false);
  return out;
}

/** HOTP：按计数器算出动态码 */
function hotp(secret: Uint8Array, counter: number, digits = TOTP_DIGITS): string {
  const buf = new ArrayBuffer(8);
  const dv = new DataView(buf);
  dv.setUint32(0, Math.floor(counter / 0x100000000), false);
  dv.setUint32(4, counter >>> 0, false);

  const hash = hmacSha1(secret, new Uint8Array(buf));
  // RFC 4226 动态截断：取最后 4 字节的低 4 位作偏移
  const offset = hash[hash.length - 1] & 0x0f;
  const code =
    ((hash[offset] & 0x7f) << 24) |
    ((hash[offset + 1] & 0xff) << 16) |
    ((hash[offset + 2] & 0xff) << 8) |
    (hash[offset + 3] & 0xff);

  return String(code % 10 ** digits).padStart(digits, '0');
}

/**
 * 计算指定时刻的 TOTP 码。
 * @param base32Secret 服务商提供的 Base32 种子（通常是大写无分隔）
 * @param at 指定时间戳（ms），默认当前时间；测试用
 */
export function totp(base32Secret: string, at: number = Date.now()): string {
  return totpWith(base32Secret, at, TOTP_DIGITS);
}

/**
 * 指定位数的 TOTP。
 *
 * 绝大多数验证器固定 6 位，但 RFC 6238 的官方测试向量是 8 位，
 * 为了能对测试向量做逐值校验，这里开放 digits 参数。
 */
export function totpWith(base32Secret: string, at: number, digits: number): string {
  const secret = base32Decode(normalizeSeed(base32Secret));
  if (secret.length === 0) return '';
  const counter = Math.floor(at / 1000 / TOTP_PERIOD);
  return hotp(secret, counter, digits);
}

/** 距离当前验证码失效还有多少秒 */
export function totpRemaining(at: number = Date.now()): number {
  return TOTP_PERIOD - Math.floor((at / 1000) % TOTP_PERIOD);
}

/** 当前所处的周期序号（用于判断是否需要刷新） */
export function totpCounter(at: number = Date.now()): number {
  return Math.floor(at / 1000 / TOTP_PERIOD);
}

/**
 * 校验种子是否合法。
 * @returns 错误信息，合法时返回 null
 */
export function validateTotpSeed(seed: string): string | null {
  const s = (seed || '').trim();
  if (!s) return '未填写 2FA 密钥';
  const cleaned = normalizeSeed(s);
  if (cleaned.length < 16) {
    // Google Authenticator 标准种子为 16 字符（80 位），宽松到 16 以上
    return `密钥过短（${cleaned.length} 位，通常是 16 位）`;
  }
  const bytes = base32Decode(s);
  if (bytes.length < 10) return '密钥解码后太短，请检查是否输错';
  const bad = [...cleaned].find((c) => !B32.includes(c));
  if (bad) return `含非法字符「${bad}」（Base32 只允许 A-Z 与 2-7）`;
  return null;
}

/**
 * 生成 otpauth:// 链接（用于导入其他验证器 App）。
 * @param issuer 服务商名，会显示在 App 里
 * @param account 账号名
 */
export function buildOtpAuthUrl(issuer: string, account: string, secret: string): string {
  const label = encodeURIComponent(`${issuer}:${account}`);
  const p = new URLSearchParams({
    secret: secret.trim().toUpperCase().replace(/\s/g, ''),
    issuer,
    algorithm: 'SHA1',
    digits: String(TOTP_DIGITS),
    period: String(TOTP_PERIOD),
  });
  return `otpauth://totp/${label}?${p.toString()}`;
}