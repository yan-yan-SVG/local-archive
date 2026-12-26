/**
 * 敏感字段加密层。
 *
 * 使用 Electron 的 safeStorage（Windows 上底层是 DPAPI）：
 *  - 密钥由操作系统凭据管理器保管，**不落盘、不进数据文件**
 *  - 密文只能被同一个 Windows 账户在同一台机器上解开
 *  - 即使数据文件被复制到其他电脑 / 其他账户，也无法解密
 *
 * 降级策略：
 *  - 若运行环境不支持 safeStorage（极少见，Linux 无 keyring 等），
 *    退化为「仅做 Base64 混淆 + 明确告警」，并在设置页展示风险提示。
 *    绝不在这种情况下静默明文落盘。
 */
import { safeStorage } from 'electron';

let available: boolean | null = null;

/** 加密能力是否可用（结果缓存，避免重复探测） */
export function isEncryptionAvailable(): boolean {
  if (available === null) {
    try {
      available = safeStorage.isEncryptionAvailable();
    } catch {
      available = false;
    }
    if (!available) {
      console.warn(
        '[crypto] 当前系统不支持 safeStorage，敏感字段将以弱保护方式存储。' +
          '请勿在共享设备上使用凭证功能。',
      );
    }
  }
  return available;
}

/** 加密状态说明，供设置页展示 */
export function encryptionStatus(): {
  available: boolean;
  backend: string;
  message: string;
} {
  const ok = isEncryptionAvailable();
  return {
    available: ok,
    backend: ok ? 'Windows DPAPI（safeStorage）' : 'Base64 弱保护（降级）',
    message: ok
      ? '密钥由 Windows 凭据管理器保管，数据文件被复制到其他电脑或账户也无法解密。'
      : '当前系统不支持系统级加密，敏感字段保护强度不足。建议在 Windows 上使用本功能。',
  };
}

/** 加密明文，返回 base64 字符串 */
export function encrypt(plain: string): string {
  if (!plain) return '';
  if (!isEncryptionAvailable()) {
    return 'plain:' + Buffer.from(plain, 'utf-8').toString('base64');
  }
  try {
    const buf = safeStorage.encryptString(plain);
    return 'dpapi:' + buf.toString('base64');
  } catch (e) {
    console.error('[crypto] 加密失败，降级为弱保护', e);
    return 'plain:' + Buffer.from(plain, 'utf-8').toString('base64');
  }
}

/** 解密，失败返回 undefined（不抛异常，避免 UI 因单条数据损坏而崩溃） */
export function decrypt(cipher: string | undefined): string | undefined {
  if (!cipher) return undefined;
  try {
    if (cipher.startsWith('dpapi:')) {
      if (!isEncryptionAvailable()) return undefined;
      const buf = Buffer.from(cipher.slice('dpapi:'.length), 'base64');
      return safeStorage.decryptString(buf);
    }
    if (cipher.startsWith('plain:')) {
      return Buffer.from(cipher.slice('plain:'.length), 'base64').toString('utf-8');
    }
    // 兼容历史明文数据
    return cipher;
  } catch (e) {
    console.error('[crypto] 解密失败（可能是数据文件来自其他系统账户）', e);
    return undefined;
  }
}

/**
 * 生成掩码串，用于 UI 默认展示。
 * 规则：保留前 3 位与后 4 位（过短的密钥只保留后 2 位），中间用圆点替代。
 * 例：sk-abc123...7890 → sk-••••••7890
 */
export function maskValue(plain: string | undefined): string {
  if (!plain) return '';
  const s = plain.trim();
  if (s.length <= 6) return '•'.repeat(Math.max(s.length, 4));
  const head = s.slice(0, 3);
  const tail = s.slice(-4);
  const dots = '•'.repeat(Math.min(12, Math.max(4, s.length - 7)));
  return `${head}${dots}${tail}`;
}

/**
 * 密钥前缀检测：不同服务商的密钥格式不同，用于录入时给出即时反馈。
 * 返回 { ok, message, level }
 */
export function validateSecretFormat(
  plain: string,
  expectedPrefix?: string,
): { ok: boolean; message: string; level: 'ok' | 'warn' | 'error' } {
  const s = (plain || '').trim();
  if (!s) return { ok: false, message: '未填写', level: 'warn' };
  if (s.length < 12) {
    return { ok: false, message: `长度偏短（${s.length} 位），请确认是否完整`, level: 'warn' };
  }
  if (/\s/.test(s)) {
    return { ok: false, message: '包含空格，请检查是否误粘贴了换行', level: 'error' };
  }
  if (expectedPrefix && !s.startsWith(expectedPrefix)) {
    return {
      ok: true,
      message: `注意：${expectedPrefix} 服务通常以 ${expectedPrefix} 开头，当前值以 ${s.slice(0, 3)} 开头`,
      level: 'warn',
    };
  }
  return { ok: true, message: '格式看起来正常', level: 'ok' };
}

/**
 * 常见密钥格式识别，用于「不知道这是谁的密钥」时反查。
 *
 * 仅基于前缀做启发式判断，不保证准确。
 *
 * 注意：规则顺序至关重要——**更具体的前缀必须排在更宽泛的之前**。
 * 例如 `sk-ant-` 同样满足 OpenAI 的 `/^sk-[A-Za-z0-9_-]{20,}$/`，
 * 若 OpenAI 排在前面，Anthropic 的密钥会被误判成 OpenAI。
 */
export function guessProvider(plain: string): { id: string; name: string } | null {
  const s = (plain || '').trim();
  if (!s) return null;
  const rules: [string, RegExp, string][] = [
    // ---- 强特征前缀：必须最先匹配 ----
    ['anthropic', /^sk-ant-/, 'Anthropic Claude'],
    ['openrouter', /^sk-or-v1-/, 'OpenRouter'],
    ['supabase', /^sbp_/, 'Supabase'],
    ['huggingface', /^hf_/, 'Hugging Face'],
    ['notion', /^ntn_/, 'Notion'],
    ['aws', /^AKIA[0-9A-Z]{16}$/, 'AWS'],
    ['slack', /^xox[baprs]-/, 'Slack'],
    ['google', /^AIza[0-9A-Za-z_-]{35}$/, 'Google API'],
    ['stripe', /^(sk|rk)_(test|live)_[A-Za-z0-9]{20,}$/, 'Stripe'],
    ['npm', /^npm_[A-Za-z0-9]{36}$/, 'npm'],
    ['docker', /^dckr_pat_[A-Za-z0-9_-]{20,}$/, 'Docker'],
    ['telegram', /^\d{8,10}:[A-Za-z0-9_-]{35}$/, 'Telegram Bot'],
    ['github', /^github_pat_[A-Za-z0-9_]{50,}$/, 'GitHub'],
    ['github', /^gh[pousr]_[A-Za-z0-9]{36,}$/, 'GitHub'],

    // ---- 弱特征：sk- 开头但已排除上述特例后才归为 OpenAI ----
    ['openai', /^sk-proj-[A-Za-z0-9_-]{20,}$/, 'OpenAI'],
    ['openai', /^sk-[A-Za-z0-9_-]{32,}$/, 'OpenAI（sk- 开头，疑似）'],
  ];
  for (const [id, re, name] of rules) {
    if (re.test(s)) return { id, name };
  }
  return null;
}

/** 估算密文长度占明文的比例，用于设置页展示磁盘占用 */
export function encryptionOverhead(plain: string): string {
  if (!plain) return '—';
  const c = encrypt(plain).length;
  const p = plain.length;
  return `${p} → ${c} 字符`;
}
