import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Eye,
  EyeOff,
  KeyRound,
  Search,
  ShieldCheck,
  Sparkles,
  Wallet,
  Wand2,
  X,
} from 'lucide-react';
import type { CredentialMeta, ProviderPreset, Resource } from '@shared/types';
import { PRESET_CATEGORY_LABEL, findPreset } from '@shared/providers';
import { USED_BY_LIMIT, normalizeUsedBy } from '@shared/usage';
import { api, fmtMoney, guessProviderFromKey } from '../lib';
import { assess, strengthColor } from '../lib/generator';
import { Modal } from './Modal';
import { useToast } from './Toast';
import { GeneratorDialog } from './GeneratorDialog';

interface Props {
  /** 传入表示编辑已有凭证，不传表示新建 */
  resource?: Resource | null;
  presets: ProviderPreset[];
  /** 从生成器预填的密钥 */
  initialSecret?: string | null;
  onClose: () => void;
  onSaved: (r: Resource) => void;
}

const CURRENCIES = ['CNY', 'USD', 'EUR', 'HKD', 'JPY'];
const CYCLES: { value: NonNullable<CredentialMeta['billingCycle']>; label: string }[] = [
  { value: 'monthly', label: '月付' },
  { value: 'quarterly', label: '季付' },
  { value: 'yearly', label: '年付' },
  { value: 'lifetime', label: '买断' },
  { value: 'unknown', label: '不确定' },
];

/** 常用到期快捷选项 */
const EXPIRY_PRESETS: { label: string; days: number }[] = [
  { label: '+1 个月', days: 30 },
  { label: '+3 个月', days: 91 },
  { label: '+1 年', days: 365 },
];

export function SecretEditor({ resource, presets, initialSecret, onClose, onSaved }: Props) {
  const toast = useToast();
  const isEdit = Boolean(resource?.id);

  const [providerId, setProviderId] = useState<string>(resource?.credential?.provider ?? '');
  const [showPicker, setShowPicker] = useState(!isEdit && !providerId);
  const [filter, setFilter] = useState('');
  const [title, setTitle] = useState(resource?.title ?? '');
  const [username, setUsername] = useState(resource?.credential?.username ?? '');
  const [secretValue, setSecretValue] = useState(initialSecret ?? '');
  const [password, setPassword] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [balance, setBalance] = useState(
    resource?.credential?.balance !== undefined ? String(resource.credential.balance) : '',
  );
  const [currency, setCurrency] = useState(resource?.credential?.currency ?? 'CNY');
  const [planName, setPlanName] = useState(resource?.credential?.planName ?? '');
  const [quota, setQuota] = useState(resource?.credential?.quota ?? '');
  const [usedBy, setUsedBy] = useState<string[]>(resource?.credential?.usedBy ?? []);
  const [usageInput, setUsageInput] = useState('');
  const [billingCycle, setBillingCycle] = useState<CredentialMeta['billingCycle']>(
    resource?.credential?.billingCycle ?? 'monthly',
  );
  const [expiresAt, setExpiresAt] = useState(
    resource?.credential?.expiresAt
      ? toDateInput(resource.credential.expiresAt)
      : '',
  );
  const [autoRenew, setAutoRenew] = useState(resource?.credential?.autoRenew ?? false);
  const [renewUrl, setRenewUrl] = useState(resource?.credential?.renewUrl ?? '');
  const [category, setCategory] = useState(resource?.category ?? '账号凭证');
  const [tagsInput, setTagsInput] = useState((resource?.tags ?? []).join(', '));
  const [notes, setNotes] = useState(resource?.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [secretHint, setSecretHint] = useState('');
  /** 内嵌密钥生成器 */
  const [showGenerator, setShowGenerator] = useState(false);

  const preset = useMemo(() => findPreset(providerId), [providerId]);
  const titleRef = useRef<HTMLInputElement>(null);
  const secretRef = useRef<HTMLInputElement>(null);

  // 已有凭证时展示掩码，明文留空表示不修改
  const existingMask = resource?.secret?.mask ?? '';
  const hasExistingSecret = Boolean(resource?.secret?.cipherValue);
  const hasExistingPassword = Boolean(resource?.secret?.cipherPassword);

  useEffect(() => {
    if (!showPicker) titleRef.current?.focus();
  }, [showPicker]);

  // 输入密钥时做格式校验 + 自动识别服务商
  useEffect(() => {
    const v = secretValue.trim();
    if (!v) {
      setSecretHint('');
      return;
    }
    const msg: string[] = [];
    if (v.length < 12) msg.push('长度偏短，请确认是否复制完整');
    if (/\s/.test(v)) msg.push('包含空格或换行，可能粘贴时带入了空白');
    if (preset?.keyPrefix && !v.startsWith(preset.keyPrefix)) {
      msg.push(`${preset.name} 的密钥通常以 ${preset.keyPrefix} 开头`);
    }
    const guessed = guessProviderFromKey(v);
    if (guessed && (!providerId || providerId === 'custom')) {
      msg.push(`看起来像 ${guessed.name} 的密钥`);
      setProviderId(guessed.id);
    }
    setSecretHint(msg.join('；'));
  }, [secretValue, preset, providerId]);

  const grouped = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const hit = q
      ? presets.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.id.includes(q) ||
            (p.defaultTags ?? []).some((t) => t.toLowerCase().includes(q)),
        )
      : presets;
    const map = new Map<string, ProviderPreset[]>();
    for (const p of hit) {
      if (!map.has(p.category)) map.set(p.category, []);
      map.get(p.category)!.push(p);
    }
    return [...map.entries()];
  }, [presets, filter]);

  const pick = (p: ProviderPreset) => {
    setProviderId(p.id);
    setShowPicker(false);
    if (!title) setTitle(p.name);
    if (!category) setCategory(p.category === 'ai' ? 'AI 服务' : defaultCatFor(p));
    if (p.currency && !resource) setCurrency(p.currency);
    if (p.planHints?.length && !planName) setPlanName(p.planHints[0]);
    setTimeout(() => secretRef.current?.focus(), 60);
  };

  const submit = async () => {
    if (!title.trim()) {
      toast('请填写名称', 'error');
      titleRef.current?.focus();
      return;
    }
    if (!secretValue.trim() && !hasExistingSecret && !isEdit) {
      toast('请填写 API Key，或先保存后再补录', 'error');
      return;
    }
    setSaving(true);
    try {
      const usageItems = normalizeUsedBy([...usedBy, ...splitUsageInput(usageInput)]);
      const credential: CredentialMeta = {
        provider: providerId || 'custom',
        username: username.trim() || undefined,
        balance: balance.trim() ? Number(balance) : undefined,
        currency,
        planName: planName.trim() || undefined,
        quota: quota.trim() || undefined,
        billingCycle,
        expiresAt: expiresAt ? new Date(`${expiresAt}T23:59:59`).getTime() : undefined,
        autoRenew,
        renewUrl: renewUrl.trim() || undefined,
        usedBy: usageItems.length ? usageItems : undefined,
      };
      const tags = tagsInput
        .split(/[,;，；\s]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      // 合并预设默认标签与用户标签
      const allTags = [...new Set([...(preset?.defaultTags ?? []), ...tags])];

      let saved: Resource | null;
      if (isEdit && resource) {
        saved = await api.updateSecret(resource.id, {
          secretValue: secretValue.trim() || undefined,
          password: password || undefined,
          credential,
        });
        // 非敏感字段走普通更新
        saved = await api.updateResource(resource.id, {
          title: title.trim(),
          category: category || undefined,
          tags: allTags,
          notes: notes.trim() || undefined,
          kind: 'secret',
        });
      } else {
        saved = await api.createResource({
          title: title.trim(),
          kind: 'secret',
          category: category || undefined,
          tags: allTags,
          notes: notes.trim() || undefined,
          favorite: false,
          custom: {},
          source: 'manual',
          url: preset?.website,
          credential,
          secret: {
            secretValue: secretValue.trim() || undefined,
            password: password || undefined,
          },
        });
      }

      if (saved) {
        toast(isEdit ? '已保存修改' : `已添加「${saved.title}」`, 'success');
        onSaved(saved);
        onClose();
      }
    } catch (e) {
      toast(`保存失败：${(e as Error).message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  // ---------- 服务商选择界面 ----------
  if (showPicker) {
    return (
      <Modal
        title="选择服务商"
        wide
        icon={<Sparkles size={15} color="var(--accent)" />}
        onClose={onClose}
      >
        <div className="picker-hint">
          选择预设后会自动填好官网、默认标签、币种与套餐候选；也可以直接输入自定义名称。
        </div>
        <div className="search-box" style={{ maxWidth: '100%', margin: '10px 0 14px' }}>
          <span className="sicon">
            <Search size={14} />
          </span>
          <input
            className="input"
            autoFocus
            placeholder="搜索服务商，如 openai / 阿里 / vps"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
          />
        </div>

        <div className="preset-scroll">
          {grouped.map(([cat, list]) => (
            <div key={cat} style={{ marginBottom: 16 }}>
              <div className="preset-cat">
                {PRESET_CATEGORY_LABEL[cat as keyof typeof PRESET_CATEGORY_LABEL] ?? cat}
                <span className="muted">（{list.length}）</span>
              </div>
              <div className="preset-grid">
                {list.map((p) => (
                  <button
                    key={p.id}
                    className="preset-card"
                    onClick={() => pick(p)}
                    type="button"
                  >
                    <span className="pc-badge" style={{ background: p.color }}>
                      {p.short}
                    </span>
                    <span className="pc-body">
                      <span className="pc-name">{p.name}</span>
                      {p.note && <span className="pc-note">{p.note}</span>}
                    </span>
                    <ChevronRight size={14} className="pc-arrow" />
                  </button>
                ))}
              </div>
            </div>
          ))}
          {grouped.length === 0 && <div className="muted" style={{ padding: 20 }}>没有匹配的服务商</div>}
        </div>

        <div className="divider" />
        <button className="btn" onClick={() => setShowPicker(false)} type="button">
          不使用预设，手动填写
        </button>
      </Modal>
    );
  }

  // ---------- 凭证编辑界面 ----------
  return (
    <>
    <Modal
      title={isEdit ? `编辑：${resource?.title}` : '添加凭证 / 订阅'}
      icon={<KeyRound size={15} color="var(--accent)" />}
      onClose={onClose}
      footer={
        <>
          {preset?.consoleUrl && (
            <button
              className="btn"
              onClick={() => api.openExternal(preset.consoleUrl!)}
              title="打开密钥管理页"
            >
              打开控制台
            </button>
          )}
          <div className="spacer" />
          <button className="btn" onClick={onClose}>
            取消
          </button>
          <button className="btn primary" onClick={submit} disabled={saving}>
            {saving ? '保存中…' : isEdit ? '保存' : '添加'}
          </button>
        </>
      }
    >
      {/* 服务商切换 */}
      <div className="row" style={{ marginBottom: 12 }}>
        {preset ? (
          <span className="provider-pill">
            <span className="pc-badge" style={{ background: preset.color, width: 20, height: 20, fontSize: 10 }}>
              {preset.short}
            </span>
            {preset.name}
            <button className="btn ghost icon sm" onClick={() => setShowPicker(true)} title="更换服务商">
              更换
            </button>
          </span>
        ) : (
          <button className="btn" onClick={() => setShowPicker(true)}>
            <Sparkles size={13} /> 选择服务商预设
          </button>
        )}
      </div>

      <label className="field">
        <span className="lbl">名称 *</span>
        <input
          ref={titleRef}
          className="input"
          value={title}
          placeholder="如：OpenAI API（生产环境）"
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') submit();
          }}
        />
      </label>

      <label className="field">
        <span className="lbl">
          账号 / 用户名
          <span className="muted">（选填）</span>
        </span>
        <input
          className="input"
          value={username}
          placeholder="登录账号、邮箱或用户 ID"
          onChange={(e) => setUsername(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
        />
      </label>

      <label className="field">
        <span className="lbl">
          API Key / 令牌
          <span className="security-note">
            <ShieldCheck size={11} /> 用 Windows DPAPI 加密存储
          </span>
        </span>
        <div className="row">
          <input
            ref={secretRef}
            className="input mono"
            type={showSecret ? 'text' : 'password'}
            value={secretValue}
            placeholder={hasExistingSecret ? `已保存：${existingMask}（留空则不修改）` : 'sk-...'}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setSecretValue(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') submit();
            }}
          />
          <button
            className="btn icon"
            onClick={() => setShowSecret((v) => !v)}
            title={showSecret ? '隐藏' : '显示'}
            type="button"
          >
            {showSecret ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
          <button
            className="btn icon"
            onClick={() => setShowGenerator(true)}
            title="用生成器创建密钥"
            type="button"
          >
            <Wand2 size={14} />
          </button>
        </div>

        {/* 强度提示：与生成器用的是同一套评估逻辑 */}
        {secretValue.trim() && (() => {
          const s = assess(secretValue);
          return (
            <div className="gen-meter" style={{ marginTop: 6 }}>
              <div className="gen-bar">
                <div
                  className="gen-bar-fill"
                  style={{
                    transform: `scaleX(${(s.score + 1) / 5})`,
                    background: strengthColor(s.score),
                  }}
                />
              </div>
              <b style={{ fontSize: 11, color: strengthColor(s.score), minWidth: 24 }}>
                {s.label}
              </b>
              <span className="muted" style={{ fontSize: 10.5 }}>
                {s.advice[0] ?? '强度良好'}
              </span>
            </div>
          );
        })()}
        {secretHint && (
          <div className="field-hint">
            <AlertTriangle size={11} /> {secretHint}
          </div>
        )}
      </label>

      <label className="field">
        <span className="lbl">
          登录密码
          <span className="muted">（选填，同样加密）</span>
        </span>
        <input
          className="input"
          type="password"
          value={password}
          placeholder={hasExistingPassword ? '已保存（留空则不修改）' : '该服务账号的登录密码'}
          autoComplete="off"
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
        />
      </label>

      <div className="field">
        <span className="lbl">
          正在被谁使用
          <span className="muted">（应用 / 项目，选填）</span>
        </span>
        <div className="usage-editor">
          {usedBy.map((name) => (
            <span className="usage-chip" key={name}>
              <span className="usage-dot" aria-hidden="true" />
              <span className="usage-name">{name}</span>
              <button
                type="button"
                className="usage-remove"
                aria-label={`解除 ${name} 的使用登记`}
                title="解除登记（不会删除 API Key）"
                onClick={() => setUsedBy((prev) => prev.filter((item) => item !== name))}
              >
                <X size={11} />
              </button>
            </span>
          ))}
          <input
            value={usageInput}
            placeholder={usedBy.length ? '继续添加…' : '如 Cursor、内部数据脚本、客户 A'}
            onChange={(e) => setUsageInput(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter' || e.key === ',' || e.key === '，') {
                e.preventDefault();
                if (usedBy.length >= USED_BY_LIMIT) {
                  toast(`最多记录 ${USED_BY_LIMIT} 个使用方`, 'info');
                  return;
                }
                const next = normalizeUsedBy([...usedBy, ...splitUsageInput(usageInput)]);
                if (next.length === usedBy.length) {
                  setUsageInput('');
                  return;
                }
                setUsedBy(next);
                setUsageInput('');
              }
            }}
          />
        </div>
        <span className="usage-help">
          记录这把 Key 当前绑定的应用或项目；点 × 解除登记，不会在服务商后台吊销密钥。
        </span>
      </div>

      <div className="divider" />
      <div className="section-label">
        <Wallet size={13} /> 余额与订阅
      </div>

      <div className="grid2" style={{ display: 'grid', gridTemplateColumns: '1fr 110px', gap: 12 }}>
        <label className="field">
          <span className="lbl">当前余额</span>
          <input
            className="input"
            type="number"
            step="0.01"
            value={balance}
            placeholder="0.00"
            onChange={(e) => setBalance(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
          />
        </label>
        <label className="field">
          <span className="lbl">币种</span>
          <select
            className="select"
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
          >
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
      </div>

      {balance.trim() && (
        <div className="field-hint" style={{ marginTop: -6, marginBottom: 12 }}>
          将显示为 {fmtMoney(Number(balance), currency)}
        </div>
      )}

      <label className="field">
        <span className="lbl">套餐名称</span>
        <input
          className="input"
          value={planName}
          list="plan-hints"
          placeholder="如 Pro $20/月"
          onChange={(e) => setPlanName(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
        />
        <datalist id="plan-hints">
          {(preset?.planHints ?? []).map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
      </label>

      <div className="grid2" style={{ display: 'grid', gridTemplateColumns: '1fr 130px', gap: 12 }}>
        <label className="field">
          <span className="lbl">到期日期</span>
          <input
            className="input"
            type="date"
            value={expiresAt}
            onChange={(e) => setExpiresAt(e.target.value)}
          />
        </label>
        <label className="field">
          <span className="lbl">计费周期</span>
          <select
            className="select"
            value={billingCycle}
            onChange={(e) => setBillingCycle(e.target.value as CredentialMeta['billingCycle'])}
          >
            {CYCLES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="row" style={{ marginTop: -6, marginBottom: 12, flexWrap: 'wrap' }}>
        {EXPIRY_PRESETS.map((p) => (
          <button
            key={p.label}
            className="btn sm"
            type="button"
            onClick={() => setExpiresAt(toDateInput(Date.now() + p.days * 86400000))}
          >
            {p.label}
          </button>
        ))}
        {expiresAt && (
          <button className="btn sm ghost" type="button" onClick={() => setExpiresAt('')}>
            清除
          </button>
        )}
        <label className="checkbox" style={{ marginLeft: 4 }}>
          <input
            type="checkbox"
            checked={autoRenew}
            onChange={(e) => setAutoRenew(e.target.checked)}
          />
          自动续费
        </label>
      </div>

      <label className="field">
        <span className="lbl">
          额度说明 <span className="muted">（选填）</span>
        </span>
        <input
          className="input"
          value={quota}
          placeholder="如：每分钟 100 万 tokens / 每月 500 次调用"
          onChange={(e) => setQuota(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
        />
      </label>

      <label className="field">
        <span className="lbl">
          续费 / 充值链接 <span className="muted">（选填）</span>
        </span>
        <input
          className="input"
          value={renewUrl}
          placeholder={preset?.billingUrl ?? 'https://...'}
          onChange={(e) => setRenewUrl(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
        />
      </label>

      <div className="divider" />

      <div className="grid2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <label className="field">
          <span className="lbl">分类</span>
          <input
            className="input"
            value={category}
            list="cat-options-secret"
            onChange={(e) => setCategory(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
          />
          <datalist id="cat-options-secret">
            {['账号凭证', 'AI 服务', '开发工具', '云服务', '会员订阅'].map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
        <label className="field">
          <span className="lbl">标签</span>
          <input
            className="input"
            value={tagsInput}
            placeholder="逗号分隔"
            onChange={(e) => setTagsInput(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
          />
        </label>
      </div>

      <label className="field">
        <span className="lbl">
          备注 <span className="muted">（选填）</span>
        </span>
        <textarea
          className="textarea"
          rows={2}
          value={notes}
          placeholder="用途说明、限额备注、轮换计划等"
          onChange={(e) => setNotes(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
        />
      </label>
    </Modal>

    {showGenerator && (
      <GeneratorDialog
        open
        keyPrefix={preset?.keyPrefix}
        onClose={() => setShowGenerator(false)}
        onUse={(v) => {
          setSecretValue(v);
          setShowGenerator(false);
        }}
      />
    )}
    </>
  );
}

/** 分类兜底：按服务商分组推断 */
function defaultCatFor(p: ProviderPreset): string {
  switch (p.category) {
    case 'ai':
      return 'AI 服务';
    case 'cloud':
      return '云服务';
    case 'dev':
      return '开发工具';
    case 'design':
      return '设计工具';
    case 'office':
      return '会员订阅';
    default:
      return '账号凭证';
  }
}

function toDateInput(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function splitUsageInput(raw: string): string[] {
  return raw.split(/[,;，；\n]+/).map((item) => item.trim()).filter(Boolean);
}

/** 供列表页「显示/隐藏密钥」按钮复用 */
export function SecretPeekButton(props: {
  resourceId: string;
  hasSecret: boolean;
  compact?: boolean;
}) {
  const toast = useToast();
  const [revealed, setRevealed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const toggle = async () => {
    if (revealed) {
      setRevealed(null);
      return;
    }
    setBusy(true);
    try {
      const r = await api.revealSecret(props.resourceId);
      if (r.failedFields.includes('secretValue')) {
        toast('密钥解密失败：数据与当前 Windows 加密密钥不匹配', 'error');
      } else if (!r.secretValue) {
        toast('没有可显示的密钥', 'info');
      } else {
        setRevealed(r.secretValue);
        toast('密钥已显示，注意不要泄露', 'info');
      }
    } catch {
      toast('解密失败，数据可能来自其他系统账户', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!props.hasSecret) return null;

  return (
    <span className="row" style={{ gap: 4 }}>
      <input
        className="input mono"
        readOnly
        value={revealed ?? ''}
        placeholder="••••••••"
        style={{ height: 26, fontSize: 11 }}
        onFocus={() => {
          if (revealed) {
            void api.writeClipboard(revealed, true);
            toast('已复制到剪贴板，将按设置自动清空', 'success');
          }
        }}
      />
      <button
        className="btn icon sm"
        onClick={toggle}
        disabled={busy}
        title={revealed ? '隐藏' : '显示密钥'}
        type="button"
      >
        {revealed ? <EyeOff size={13} /> : <Eye size={13} />}
      </button>
      {revealed && (
        <button
          className="btn icon sm"
          title="复制"
          type="button"
          onClick={async () => {
            await api.writeClipboard(revealed, true);
            toast('已复制，剪贴板将自动清空', 'success');
          }}
        >
          <Check size={13} />
        </button>
      )}
    </span>
  );
}
