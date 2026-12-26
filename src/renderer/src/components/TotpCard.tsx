import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, RefreshCw, ShieldCheck, Timer } from 'lucide-react';
import { TOTP_PERIOD, totp, totpCounter, totpRemaining, validateTotpSeed } from '../lib/totp';
import { strengthColor } from '../lib/generator';
import { api } from '../lib';
import { useToast } from './Toast';

interface Props {
  resourceId: string;
  /** 明文种子；不传则组件自行按需解密 */
  seed?: string | null;
  /** 由父组件提供解密能力时为 true */
  canReveal?: boolean;
  compact?: boolean;
}

/**
 * TOTP 动态验证码展示器。
 *
 * 安全设计：
 *  - 种子默认不加载，用户点击「生成验证码」时才通过 IPC 解密
 *  - 6 位码只在内存中存在，随周期自动轮换，不写盘、不打日志
 *  - 复制走主进程剪贴板并按设置延时清空（与密码复制同一策略）
 *
 * 为什么本地算而不是跳转到网站：
 *  - 免去来回切换，避免把账号信息暴露给第三方站点
 *  - 可离线使用
 */
export function TotpCard({ resourceId, seed, canReveal = true, compact = false }: Props) {
  const toast = useToast();
  const [plain, setPlain] = useState<string | null>(seed ?? null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  // 倒计时与验证码共用时间快照；每秒只刷新本组件，验证码仅在跨周期时重算。
  const [now, setNow] = useState(() => Date.now());
  const active = Boolean(plain);

  useEffect(() => {
    if (!active) return;
    let timer: number | undefined;
    const tick = () => {
      if (timer !== undefined) window.clearTimeout(timer);
      const at = Date.now();
      setNow(at);
      // 对齐真实秒边界，避免从打开卡片的时刻开始累计漂移。
      timer = window.setTimeout(tick, 1000 - (at % 1000));
    };
    const onVisible = () => {
      if (!document.hidden) tick();
    };
    tick();
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      window.removeEventListener('focus', tick);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [active]);

  // 资源切换时清掉明文，避免残留
  useEffect(() => {
    setPlain(seed ?? null);
  }, [resourceId, seed]);

  const counter = totpCounter(now);
  const code = useMemo(
    () => (plain ? totp(plain, counter * TOTP_PERIOD * 1000) : ''),
    [plain, counter],
  );
  const remaining = totpRemaining(now);
  const pct = (remaining / TOTP_PERIOD) * 100;

  const load = async () => {
    setLoading(true);
    try {
      const r = await api.revealSecret(resourceId);
      if (r.failedFields.includes('totpSecret')) {
        toast('2FA 密钥解密失败：数据与当前 Windows 加密密钥不匹配', 'error');
        return;
      }
      if (!r.totpSecret) {
        toast('这条记录没有保存 2FA 密钥', 'info');
        return;
      }
      const err = validateTotpSeed(r.totpSecret);
      if (err) {
        toast(`2FA 密钥有问题：${err}`, 'error');
        return;
      }
      setPlain(r.totpSecret);
    } catch (e) {
      toast(`解密失败：${(e as Error).message}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  const copy = async () => {
    if (!plain) return;
    // 点击可能刚好跨周期，或发生在窗口恢复后的首次定时刷新之前。
    const at = Date.now();
    const currentCode = totp(plain, at);
    if (!currentCode) return;
    setNow(at);
    const r = await api.writeClipboard(currentCode, true);
    const clearIn = r.clearIn ?? 0;
    setCopied(true);
    toast(
      clearIn > 0 ? `验证码已复制，${clearIn} 秒后清空剪贴板` : '验证码已复制',
      'success',
    );
    setTimeout(() => setCopied(false), 1600);
  };

  // ---- 未加载状态：只显示入口，不主动解密 ----
  if (!plain) {
    return (
      <div className="totp-card idle">
        <div className="totp-idle-row">
          <ShieldCheck size={14} color="var(--text-muted)" />
          <span>2FA 动态验证码</span>
        </div>
        {canReveal && (
          <button className="btn sm" onClick={load} disabled={loading}>
            <RefreshCw size={12} className={loading ? 'spin' : undefined} />
            {loading ? '解密中…' : '生成验证码'}
          </button>
        )}
        <p className="totp-hint">本地计算，不会把账号信息发给第三方网站</p>
      </div>
    );
  }

  // ---- 已加载：显示 6 位码 + 倒计时环 ----
  return (
    <div className={`totp-card${compact ? ' compact' : ''}`}>
      <div className="totp-head">
        <span className="totp-label">
          <ShieldCheck size={13} color="var(--ok)" /> 2FA 动态验证码
        </span>
        <span className="totp-ttl">
          <Timer size={11} /> {remaining}s
        </span>
      </div>

      <div className="totp-main">
        <button
          className={`totp-code${remaining <= 5 ? ' urgent' : ''}`}
          onClick={copy}
          title="点击复制（剪贴板会自动清空）"
        >
          {code.slice(0, 3)}
          <span className="totp-gap" />
          {code.slice(3)}
        </button>

        <div className="totp-ring" title={`${remaining} 秒后刷新`}>
          <svg width="34" height="34" viewBox="0 0 34 34">
            <circle cx="17" cy="17" r="15" fill="none" stroke="var(--bg-active)" strokeWidth="3" />
            <circle
              cx="17"
              cy="17"
              r="15"
              fill="none"
              stroke={remaining <= 5 ? 'var(--caution)' : 'var(--ok)'}
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray={`${(pct / 100) * 94.2} 94.2`}
              transform="rotate(-90 17 17)"
              style={{ transition: 'stroke-dasharray 1s linear' }}
            />
          </svg>
          <span className="totp-ring-num">{remaining}</span>
        </div>
      </div>

      <div className="totp-foot">
        <button className="btn sm ghost" onClick={copy}>
          {copied ? <Check size={12} /> : <Copy size={12} />}
          {copied ? '已复制' : '复制'}
        </button>
        <button
          className="btn sm ghost"
          onClick={() => {
            setPlain(null);
            void api.clearClipboard();
          }}
          title="清除内存中的种子并清空剪贴板"
        >
          清除
        </button>
        <span className="totp-seed-hint" style={{ color: strengthColor(0) }}>
          RFC 6238 · 30s
        </span>
      </div>
    </div>
  );
}
