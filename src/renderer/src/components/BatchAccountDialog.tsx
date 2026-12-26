import { useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, ClipboardCopy, PackagePlus, Sparkles, X } from 'lucide-react';
import { Modal } from './Modal';
import { useToast } from './Toast';
import { api } from '../lib';
import {
  buildBatchImportPayload,
  formatBundleForDelivery,
  mergeBalanceLines,
  parseAccountBundle,
  type ParsedAccount,
} from '../lib/bundle';
import { validateTotpSeed } from '../lib/totp';

interface Props {
  open: boolean;
  onClose: () => void;
  /** 选中的服务商；决定新建记录的 provider 字段与默认分类 */
  provider?: string;
  onImported: () => void;
}

/**
 * 账号包批量录入。
 *
 * 面向的实际场景是「一次拿到一批账号，四个字段：账号、密码、密钥、余额」：
 *   user@example.com    mypassword    sk-1a2b3c…   300
 *   rapidtrial----8urxhIAVnmK1s----QPHWF37377PMF6PL----31元
 *
 * 「密钥」有两种形态：交付文本里多数是 API Key（sk-…），少数是 2FA 种子，
 * 按值的形态自动分流，分别写进 secret.secretValue 与 secret.totpSecret。
 *
 * 设计取舍：
 *  - 先解析预览再入库，不直接写。解析错了改文本重来即可，
 *    写坏了还得一条条删。
 *  - 每条独立入库（而非打包成一条），这样每条的密钥与余额都能独立使用。
 *  - 解析不出密钥的不阻止入库——有的账号就是没开二次验证。
 *  - 余额可写在第四段，也可以单独粘贴一批「账号还有 X 元」，两边都收。
 */
export function BatchAccountDialog({ open, provider, onClose, onImported }: Props) {
  const toast = useToast();
  const closeRef = useRef<() => void>(null);
  const [secretText, setSecretText] = useState('');
  const [balanceText, setBalanceText] = useState('');
  const [providerValue, setProviderValue] = useState(provider ?? '');
  const [category, setCategory] = useState('');
  const [tagText, setTagText] = useState('');
  const [saving, setSaving] = useState(false);

  const parsed = useMemo<ParsedAccount[]>(
    () => mergeBalanceLines(parseAccountBundle(secretText), balanceText),
    [secretText, balanceText],
  );

  // null = 默认全选；空 Set = 用户明确取消全部。旧写法把空 Set 当成「全选」，
  // 导致「全不选」按钮实际失效。
  const [picked, setPicked] = useState<Set<number> | null>(null);
  const pickedSet = picked ?? new Set(parsed.map((_, i) => i));
  const pickedList = parsed.filter((_, i) => pickedSet.has(i));
  const allPicked = parsed.length > 0 && pickedSet.size === parsed.length;

  const stats = useMemo(() => {
    // 「密钥」既可能是 API Key，也可能是 2FA 种子，两者都算填了密钥
    const withKey = pickedList.filter((a) => Boolean(a.secretKey || a.totpSecret)).length;
    const badTotp = pickedList.filter((a) => a.totpSecret && validateTotpSeed(a.totpSecret)).length;
    const withBalance = pickedList.filter((a) => a.balance !== undefined).length;
    const totals = new Map<string, number>();
    for (const a of pickedList) {
      if (a.balance === undefined) continue;
      const key = a.currency || '未注明';
      totals.set(key, (totals.get(key) ?? 0) + a.balance);
    }
    const balanceSummary = Array.from(totals.entries())
      .map(([currency, amount]) =>
        currency === '未注明' ? `${amount}(未注明币种)` : `${amount} ${currency}`,
      )
      .join(' + ');
    const issues = pickedList.filter((a) => a.issues?.length).length;
    return { withKey, badTotp, withBalance, balanceSummary, issues };
  }, [pickedList]);

  if (!open) return null;

  const toggle = (i: number) => {
    const next = new Set(pickedSet);
    if (next.has(i)) next.delete(i);
    else next.add(i);
    setPicked(next);
  };

  const toggleAll = () => {
    setPicked(allPicked ? new Set() : null);
  };

  const submit = async () => {
    if (pickedList.length === 0) return;
    setSaving(true);
    let okCount = 0;
    const failed: string[] = [];

    for (const a of pickedList) {
      try {
        await api.createResource(buildBatchImportPayload(a, {
          provider: providerValue.trim() || provider,
          category,
          tags: tagText,
        }));
        okCount++;
      } catch (e) {
        failed.push(`${a.username}: ${(e as Error).message}`);
      }
    }

    setSaving(false);
    if (okCount > 0) {
      toast(`成功导入 ${okCount} 条账号`, 'success');
      onImported();
    }
    if (failed.length > 0) {
      toast(`${failed.length} 条失败：${failed[0]}`, 'error');
    }
    if (failed.length === 0) {
      setSecretText('');
      setBalanceText('');
      setPicked(null);
      closeRef.current?.();
    }
  };

  const copyDelivery = async () => {
    const text = formatBundleForDelivery(pickedList);
    await navigator.clipboard.writeText(text);
    toast(`已复制 ${pickedList.length} 条（发货格式）`, 'success');
  };

  return (
    <Modal
      title="批量录入账号"
      icon={<PackagePlus size={15} color="var(--accent)" />}
      onClose={onClose}
      closeRef={closeRef}
      wide
      footer={
        <>
          <span className="muted" style={{ fontSize: 11, marginRight: 'auto' }}>
            {pickedList.length > 0 ? (
              <>
                已选 {pickedList.length} 条
                {stats.withKey > 0 && ` · ${stats.withKey} 条含密钥`}
                {stats.withBalance > 0 && ` · 余额 ${stats.balanceSummary}`}
              </>
            ) : (
              '粘贴左侧文本后自动解析'
            )}
          </span>
          {pickedList.length > 0 && (
            <button className="btn" onClick={copyDelivery}>
              <ClipboardCopy size={13} /> 复制发货格式
            </button>
          )}
          <button className="btn" onClick={() => closeRef.current?.()}>
            取消
          </button>
          <button
            className="btn primary"
            disabled={pickedList.length === 0 || saving}
            onClick={submit}
          >
            {saving ? '导入中…' : `导入 ${pickedList.length} 条`}
          </button>
        </>
      }
    >
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        {/* 输入区 */}
        <div>
          <label className="field">
            <span className="lbl">
              账号 · 密码 · 密钥 · 余额
              <span className="muted"> 单行、多行、表格或 JSON 均可</span>
            </span>
            <textarea
              className="textarea"
              rows={7}
              value={secretText}
              placeholder={
                '自动识别以下写法：\n' +
                'user@example.com    mypassword    sk-1a2b3c4d5e6f7g8h9i0j    300\n' +
                'rapidtrial----8urxhIAVnmK1s----QPHWF37377PMF6PL----31元\n' +
                'user@site.com | mypassword | JBSWY3DPEHPK3PXP | 24元\n\n' +
                '账号: user@example.com\n密码: mypassword\n密钥: sk-1a2b3c4d5e6f7g8h9i0j\n余额: 300'
              }
              onChange={(e) => setSecretText(e.target.value)}
              style={{ fontFamily: 'Consolas, monospace', fontSize: 11.5, lineHeight: 1.7 }}
            />
          </label>
          <div className="field-hint">
            <Sparkles size={11} />
            自动识别 ---- / | / 空格、CSV/TSV、JSON 与 otpauth；四段顺序不限，密钥可填 API Key 或 2FA 种子
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 8 }}>
            <label className="field">
              <span className="lbl">服务商（选填）</span>
              <input
                className="input"
                value={providerValue}
                placeholder={provider || '自动识别，如 AgentRouter'}
                onChange={(e) => setProviderValue(e.target.value)}
              />
            </label>
            <label className="field">
              <span className="lbl">分类（选填）</span>
              <input
                className="input"
                value={category}
                placeholder="默认：账号凭证"
                onChange={(e) => setCategory(e.target.value)}
              />
            </label>
            <label className="field" style={{ gridColumn: '1 / -1' }}>
              <span className="lbl">标签（选填）</span>
              <input
                className="input"
                value={tagText}
                placeholder="逗号分隔，如：主力、待测、月付"
                onChange={(e) => setTagText(e.target.value)}
              />
            </label>
          </div>

          <label className="field" style={{ marginTop: 10 }}>
            <span className="lbl">
              余额追加（选填）
              <span className="muted"> 每行一条，按账号自动关联</span>
            </span>
            <textarea
              className="textarea"
              rows={3}
              value={balanceText}
              placeholder={'2079255138@qq.com还有24元\nrapidtrial对应的AgentRouter还有31元\nuser 还有 $9.5'}
              onChange={(e) => setBalanceText(e.target.value)}
              style={{ fontSize: 11.5, lineHeight: 1.7 }}
            />
          </label>
        </div>

        {/* 预览区 */}
        <div>
          <div className="row" style={{ marginBottom: 6 }}>
            <span className="lbl" style={{ margin: 0, flex: 1 }}>
              解析预览
              {parsed.length > 0 && (
                <span className="muted"> {parsed.length} 条</span>
              )}
            </span>
            {parsed.length > 0 && (
              <button className="btn ghost sm" onClick={toggleAll} type="button">
                {allPicked ? '全不选' : '全选'}
              </button>
            )}
          </div>

          {parsed.length === 0 ? (
            <div
              style={{
                padding: '30px 16px',
                textAlign: 'center',
                color: 'var(--text-muted)',
                fontSize: 12,
                border: '1px dashed var(--border-strong)',
                borderRadius: 'var(--radius-sm)',
                lineHeight: 1.8,
              }}
            >
              粘贴后在此预览
              <br />
              账号、密码、密钥、余额逐列核对，确认无误再导入
            </div>
          ) : (
            <div className="batch-preview">
              <div className="batch-row head">
                <span />
                <span>账号</span>
                <span>密码</span>
                <span>密钥</span>
                <span>余额</span>
              </div>
              {parsed.map((a, i) => {
                const keyErr = a.totpSecret ? validateTotpSeed(a.totpSecret) : null;
                const keyValue = a.secretKey ?? a.totpSecret;
                const keyTitle = a.secretKey
                  ? `API Key · ${a.secretKey}`
                  : a.totpSecret
                    ? `${keyErr ? `2FA 密钥异常：${keyErr}` : '2FA 密钥有效'} · ${a.totpSecret}`
                    : '未填密钥';
                const extras = [
                  a.provider ? <span key="p" className="batch-extra-chip" title="服务商">{a.provider}</span> : null,
                  a.recoveryCodes ? <span key="r" className="batch-extra-chip" title={a.recoveryCodes}>恢复码</span> : null,
                  a.url ? <span key="u" className="batch-extra-chip" title={a.url}>链接</span> : null,
                  a.notes ? <span key="n" className="batch-extra-chip" title={a.notes}>备注</span> : null,
                  a.tags?.length ? <span key="t" className="batch-extra-chip">#{a.tags.join(' #')}</span> : null,
                ].filter(Boolean);
                return (
                  <div
                    key={i}
                    className="batch-row"
                    style={{ cursor: 'pointer', background: pickedSet.has(i) ? undefined : 'var(--bg-hover)' }}
                    onClick={() => toggle(i)}
                    title={a.issues?.join('；')}
                  >
                    <span className="bi">
                      {pickedSet.has(i) ? (
                        <Check size={13} color="var(--accent)" />
                      ) : (
                        <X size={13} color="var(--text-muted)" />
                      )}
                    </span>
                    <span className="bf" title={a.username}>
                      {a.username}
                    </span>
                    <span className={`bf${a.password ? '' : ' dim'}`} title={a.password ?? '未填密码'}>
                      {a.password ? maskMid(a.password) : '无'}
                    </span>
                    <span
                      className={`bf${keyValue ? (keyErr ? ' batch-bad' : ' batch-ok') : ' dim'}`}
                      title={keyTitle}
                    >
                      {keyValue ? maskKey(keyValue) : '无'}
                    </span>
                    <span
                      className={`bf${a.balance === undefined ? ' dim' : ''}`}
                      title={a.balance === undefined ? '未记录余额' : '余额'}
                    >
                      {a.balance === undefined ? '—' : `${a.balance}${a.currency ? ` ${a.currency}` : ''}`}
                    </span>
                    {(extras.length > 0 || a.issues?.length) && (
                      <span className="batch-extra">
                        {a.issues?.length ? (
                          <AlertTriangle size={10} className="batch-bad" />
                        ) : null}
                        {extras}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {stats.badTotp > 0 && (
            <div className="card-hint warn" style={{ marginTop: 8 }}>
              <AlertTriangle size={11} style={{ verticalAlign: -1, marginRight: 3 }} />
              {stats.badTotp} 条的 2FA 密钥格式可能有问题，导入后请核对
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

/** 预览时只显示密码首尾，中间打码 */
function maskMid(s: string): string {
  if (s.length <= 4) return '••••';
  return `${s.slice(0, 2)}${'•'.repeat(Math.min(8, s.length - 4))}${s.slice(-2)}`;
}

/** 密钥只露前 4 位，够核对开头即可 */
function maskKey(s: string): string {
  return s.length <= 4 ? s : `${s.slice(0, 4)}…`;
}
