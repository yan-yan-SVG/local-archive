import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  CalendarClock,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  FolderOpen,
  KeyRound,
  Link2,
  Pencil,
  Plus,
  Star,
  StickyNote,
  Zap,
  Wallet,
  X,
} from 'lucide-react';
import type { AppSettings, CustomFieldDef, Resource, ResourceKind, Stats } from '@shared/types';
import { USED_BY_LIMIT, normalizeUsedBy } from '@shared/usage';
import { api, BILLING_LABEL, fmtDateTime, fmtMoney, fmtRelative } from '../lib';
import { useToast } from './Toast';
import { TotpCard } from './TotpCard';
import { ProviderBadge } from './SubscriptionBoard';
import { findPreset } from '@shared/providers';
import { VaultScene } from './VaultScene';

interface Props {
  resource: Resource | null;
  resources: Resource[];
  settings: AppSettings;
  allCategories: string[];
  stats: Stats;
  filterLabel?: string | null;
  resultCount: number;
  onPickResource: (resource: Resource) => void;
  onPatch: (id: string, patch: Partial<Resource>) => Promise<void>;
  onOpen: (r: Resource) => void;
  onEditSecret: (r: Resource) => void;
  onCreate: (kind: ResourceKind) => void;
  onQuickAdd: () => void;
  onClearFilters: () => void;
  onClose: () => void;
}

export function DetailPanel({
  resource,
  resources,
  settings,
  allCategories,
  stats,
  filterLabel,
  resultCount,
  onPickResource,
  onPatch,
  onOpen,
  onEditSecret,
  onCreate,
  onQuickAdd,
  onClearFilters,
  onClose,
}: Props) {
  const toast = useToast();
  const [tagInput, setTagInput] = useState('');
  const [newCat, setNewCat] = useState(false);
  const [usageInput, setUsageInput] = useState('');
  const [usageSaving, setUsageSaving] = useState(false);
  const [customDraft, setCustomDraft] = useState<Record<string, string>>({});
  const titleRef = useRef<HTMLInputElement>(null);
  const idRef = useRef(resource?.id);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 切换资源时重置草稿
  useEffect(() => {
    if (idRef.current !== resource?.id) {
      idRef.current = resource?.id;
      setTagInput('');
      setUsageInput('');
      setNewCat(false);
      setCustomDraft(resource?.custom ?? {});
    }
  }, [resource?.id, resource?.custom]);

  const customFields: CustomFieldDef[] = useMemo(() => settings.customFields, [settings.customFields]);

  if (!resource) {
    return (
      <aside className="detail detail-stage">
        <VaultOverview
          stats={stats}
          filterLabel={filterLabel}
          resultCount={resultCount}
          resources={resources}
          onPickResource={onPickResource}
          onCreate={onCreate}
          onQuickAdd={onQuickAdd}
          onClearFilters={onClearFilters}
        />
      </aside>
    );
  }

  const kindIcon =
    resource.kind === 'link' ? (
      <Link2 size={15} />
    ) : resource.kind === 'file' ? (
      <FileText size={15} />
    ) : resource.kind === 'secret' ? (
      <KeyRound size={15} />
    ) : (
      <StickyNote size={15} />
    );

  const save = (patch: Partial<Resource>) => {
    void onPatch(resource.id, patch);
  };

  const usedBy = resource.credential?.usedBy ?? [];

  const updateUsedBy = async (next: string[], successMessage: string) => {
    setUsageSaving(true);
    try {
      await onPatch(resource.id, {
        credential: {
          ...resource.credential,
          usedBy: next.length ? next : undefined,
        },
      });
      setUsageInput('');
      toast(successMessage, 'success');
    } catch (e) {
      toast(`使用登记更新失败：${(e as Error).message}`, 'error');
    } finally {
      setUsageSaving(false);
    }
  };

  const addUsage = () => {
    const raw = usageInput.trim();
    if (!raw || usageSaving) return;
    if (usedBy.length >= USED_BY_LIMIT) {
      toast(`最多记录 ${USED_BY_LIMIT} 个使用方`, 'info');
      return;
    }
    const entered = raw.split(/[,;，；\n]+/).map((item) => item.trim()).filter(Boolean);
    const next = normalizeUsedBy([...usedBy, ...entered]);
    if (next.length === usedBy.length) {
      setUsageInput('');
      toast('这个使用方已经记录过了', 'info');
      return;
    }
    void updateUsedBy(next, `已记录 ${next.length - usedBy.length} 个使用方`);
  };

  const removeUsage = (name: string) => {
    if (usageSaving) return;
    void updateUsedBy(
      usedBy.filter((item) => item !== name),
      `已解除「${name}」的使用登记`,
    );
  };

  const addTag = (raw: string) => {
    const name = raw.trim();
    if (!name) return;
    if (resource.tags.includes(name)) {
      setTagInput('');
      return;
    }
    save({ tags: [...resource.tags, name] });
    setTagInput('');
  };

  const removeTag = (t: string) => save({ tags: resource.tags.filter((x) => x !== t) });

  const commitCustom = () => {
    const next = { ...resource.custom };
    let changed = false;
    for (const [k, v] of Object.entries(customDraft)) {
      const val = (v ?? '').trim();
      if (val !== (resource.custom[k] ?? '')) {
        changed = true;
        if (val) next[k] = val;
        else delete next[k];
      }
    }
    if (changed) save({ custom: next });
  };

  return (
    <aside className="detail">
      <div className="d-head">
        <span style={{ color: 'var(--accent)', display: 'flex' }}>{kindIcon}</span>
        <span className="ttl">资源详情</span>
        <button
          className={`btn ghost icon sm${resource.favorite ? ' fav-on' : ''}`}
          title={resource.favorite ? '取消收藏' : '收藏'}
          onClick={() => save({ favorite: !resource.favorite })}
          style={resource.favorite ? { color: 'var(--star)' } : undefined}
        >
          <Star size={15} fill={resource.favorite ? 'currentColor' : 'none'} />
        </button>
        <button className="btn ghost icon sm" title="关闭详情" onClick={onClose}>
          <X size={15} />
        </button>
      </div>

      <div className="d-scroll">
        <input
          ref={titleRef}
          className="input d-title-input"
          defaultValue={resource.title}
          key={`title-${resource.id}-${resource.title}`}
          placeholder="资源标题"
          onBlur={(e) => {
            const v = e.target.value.trim();
            if (v && v !== resource.title) save({ title: v });
            else if (!v) e.target.value = resource.title;
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
        />

        {resource.kind !== 'note' && (
          <>
            {resource.kind === 'link' && (
              <div className="link-row">
                <input
                  className="input"
                  defaultValue={resource.url ?? ''}
                  key={`url-${resource.id}-${resource.url ?? ''}`}
                  placeholder="https://example.com"
                  onBlur={(e) => {
                    const v = e.target.value.trim();
                    if (v !== (resource.url ?? '')) save({ url: v || undefined });
                  }}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                  }}
                />
                <button
                  className="btn icon"
                  title="在默认浏览器中打开"
                  onClick={() => resource.url && onOpen(resource)}
                  disabled={!resource.url}
                >
                  <ExternalLink size={14} />
                </button>
              </div>
            )}
            {resource.kind === 'file' && (
              <div className="link-row">
                <input
                  className="input"
                  defaultValue={resource.filePath ?? ''}
                  key={`fp-${resource.id}-${resource.filePath ?? ''}`}
                  placeholder="D:\资料\文档.pdf"
                  onBlur={(e) => {
                    const v = e.target.value.trim();
                    if (v !== (resource.filePath ?? '')) save({ filePath: v || undefined });
                  }}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                  }}
                />
                <button className="btn icon" title="打开文件" onClick={() => onOpen(resource)}>
                  <FolderOpen size={14} />
                </button>
                <button
                  className="btn icon"
                  title="在资源管理器中显示"
                  onClick={() => resource.filePath && api.showItem(resource.filePath)}
                >
                  <ExternalLink size={14} />
                </button>
              </div>
            )}
          </>
        )}

        {/* ---------- 凭证专属区块 ---------- */}
        {resource.kind === 'secret' && (
          <>
            <div className="divider" />
            <div className="section-label">
              <KeyRound size={13} /> 凭证与订阅
              <span className="spacer" />
              <button
                className="btn ghost sm"
                type="button"
                onClick={() => onEditSecret(resource)}
              >
                <Pencil size={12} /> 编辑凭证
              </button>
            </div>

            {/* 2FA 动态验证码：本地计算，不经过第三方网站 */}
            {resource.secret?.cipherTotp && (
              <TotpCard resourceId={resource.id} />
            )}

            {/* 服务商 */}
            <div className="kv-row">
              <span className="k">服务商</span>
              <span className="row" style={{ gap: 6 }}>
                <ProviderBadge provider={resource.credential?.provider} size={20} />
                <b>{findPreset(resource.credential?.provider)?.name ?? resource.title}</b>
                {findPreset(resource.credential?.provider)?.consoleUrl && (
                  <button
                    className="btn ghost icon sm"
                    title="打开控制台"
                    onClick={() => {
                      const u = findPreset(resource.credential?.provider)?.consoleUrl;
                      if (u) void api.openExternal(u);
                    }}
                  >
                    <ExternalLink size={13} />
                  </button>
                )}
              </span>
            </div>

            {resource.credential?.username && (
              <div className="kv-row">
                <span className="k">账号</span>
                <span className="v">{resource.credential.username}</span>
              </div>
            )}

            {/* 密钥：默认掩码，点击眼睛才解密 */}
            <div className="secret-block">
              <div className="sb-label">
                API Key / 令牌
                <span className="sb-enc">
                  <ShieldIcon /> DPAPI 加密
                </span>
              </div>
              <SecretField resource={resource} field="secretValue" label="密钥" />
              {resource.secret?.cipherPassword && (
                <>
                  <div className="sb-label" style={{ marginTop: 8 }}>
                    登录密码
                  </div>
                  <SecretField resource={resource} field="password" label="密码" />
                </>
              )}
              {!resource.secret?.cipherValue && (
                <button
                  className="btn sm"
                  style={{ marginTop: 6 }}
                  type="button"
                  onClick={() => onEditSecret(resource)}
                >
                  <Plus size={12} /> 补录 API Key
                </button>
              )}
            </div>

            <div className="usage-block">
              <div className="usage-head">
                <span className="usage-title">
                  <Link2 size={12} /> 使用中
                </span>
                <span className="usage-counter">{usedBy.length} 处</span>
              </div>
              {usedBy.length ? (
                <div className="usage-chips">
                  {usedBy.map((name) => (
                    <span className="usage-chip" key={name}>
                      <span className="usage-dot" aria-hidden="true" />
                      <span className="usage-name">{name}</span>
                      <button
                        type="button"
                        className="usage-remove"
                        disabled={usageSaving}
                        aria-label={`解除 ${name} 的使用登记`}
                        title="解除登记（不会删除 API Key）"
                        onClick={() => removeUsage(name)}
                      >
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="usage-empty">尚未登记使用方，容易与同服务商的其他 Key 混淆。</p>
              )}
              <div className="usage-add">
                <input
                  className="input"
                  value={usageInput}
                  placeholder="应用 / 项目名称"
                  disabled={usageSaving}
                  aria-label="新增 API Key 使用方"
                  onChange={(e) => setUsageInput(e.target.value)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addUsage();
                    }
                  }}
                />
                <button
                  className="btn sm"
                  type="button"
                  disabled={usageSaving || !usageInput.trim()}
                  onClick={addUsage}
                >
                  <Plus size={12} /> 记录
                </button>
              </div>
              <p className="usage-note">解除登记只移除这里的使用记录，不会删除或吊销 API Key。</p>
            </div>

            {/* 余额 */}
            <div className="kv-row">
              <span className="k">余额</span>
              <span className="row" style={{ gap: 5 }}>
                <Wallet size={12} color="var(--text-muted)" />
                <b
                  className={
                    resource.credential?.balance !== undefined &&
                    resource.credential.balance <= 0
                      ? 'danger'
                      : undefined
                  }
                >
                  {fmtMoney(resource.credential?.balance, resource.credential?.currency ?? 'CNY')}
                </b>
              </span>
            </div>

            {/* 套餐与到期 */}
            {resource.credential?.planName && (
              <div className="kv-row">
                <span className="k">套餐</span>
                <span className="v">
                  {resource.credential.planName}
                  {resource.credential.billingCycle && (
                    <span className="tag-mini" style={{ marginLeft: 5 }}>
                      {BILLING_LABEL[resource.credential.billingCycle]}
                    </span>
                  )}
                </span>
              </div>
            )}
            <div className="kv-row">
              <span className="k">到期</span>
              <span className="row" style={{ gap: 5 }}>
                <CalendarClock size={12} color="var(--text-muted)" />
                <b className={expiryClass(resource.credential?.expiresAt, settings.expiryWarnDays)}>
                  {resource.credential?.expiresAt
                    ? fmtDateTime(resource.credential.expiresAt).slice(0, 10)
                    : '未设置'}
                </b>
                {resource.credential?.autoRenew && <span className="tag-mini ok">自动续费</span>}
              </span>
            </div>

            {resource.credential?.quota && (
              <div className="kv-row">
                <span className="k">额度</span>
                <span className="v">{resource.credential.quota}</span>
              </div>
            )}

            {resource.credential?.renewUrl && (
              <button
                className="btn sm"
                style={{ marginTop: 8, width: '100%' }}
                onClick={() => api.openExternal(resource.credential!.renewUrl!)}
              >
                <ExternalLink size={12} /> 去续费 / 充值
              </button>
            )}
          </>
        )}

        <div className="divider" />

        <label className="field">
          <span className="lbl">分类</span>
          {newCat ? (
            <div className="row">
              <input
                className="input"
                autoFocus
                placeholder="输入新分类名"
                list="cat-options"
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') {
                    const el = e.target as HTMLInputElement;
                    if (el.value.trim()) save({ category: el.value.trim() });
                    setNewCat(false);
                  }
                  if (e.key === 'Escape') setNewCat(false);
                }}
                onBlur={(e) => {
                  if (e.target.value.trim()) save({ category: e.target.value.trim() });
                  setNewCat(false);
                }}
              />
              <datalist id="cat-options">
                {allCategories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
          ) : (
            <div className="row">
              <select
                className="select"
                value={resource.category ?? ''}
                onChange={(e) => save({ category: e.target.value || undefined })}
              >
                <option value="">（未分类）</option>
                {allCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <button className="btn icon" title="新建分类" onClick={() => setNewCat(true)}>
                <Plus size={14} />
              </button>
            </div>
          )}
        </label>

        <label className="field">
          <span className="lbl">标签</span>
          <div className="tags-edit">
            {resource.tags.map((t) => (
              <span key={t} className="tag-chip on">
                {t}
                <span className="x" onClick={() => removeTag(t)} title="移除标签">
                  ×
                </span>
              </span>
            ))}
            <input
              placeholder="输入后回车添加"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter' || e.key === ',' || e.key === '，') {
                  e.preventDefault();
                  addTag(tagInput);
                } else if (e.key === 'Backspace' && !tagInput && resource.tags.length) {
                  removeTag(resource.tags[resource.tags.length - 1]);
                }
              }}
            />
          </div>
        </label>

        <label className="field">
          <span className="lbl">描述</span>
          <textarea
            className="textarea"
            rows={3}
            defaultValue={resource.description ?? ''}
            key={`desc-${resource.id}`}
            placeholder="简要说明这条资源的用途"
            onBlur={(e) => {
              const v = e.target.value;
              if (v !== (resource.description ?? '')) save({ description: v || undefined });
            }}
            onKeyDown={(e) => e.stopPropagation()}
          />
        </label>

        <label className="field">
          <span className="lbl">备注</span>
          <textarea
            className="textarea"
            rows={4}
            defaultValue={resource.notes ?? ''}
            key={`notes-${resource.id}`}
            placeholder="可写更详细的补充信息"
            onBlur={(e) => {
              const v = e.target.value;
              if (v !== (resource.notes ?? '')) save({ notes: v || undefined });
            }}
            onKeyDown={(e) => e.stopPropagation()}
          />
        </label>

        {customFields.length > 0 && (
          <>
            <div className="divider" />
            <div style={{ fontSize: 12, color: 'var(--text-soft)', marginBottom: 8 }}>
              自定义字段
            </div>
            {customFields.map((f) => (
              <label className="field" key={f.key}>
                <span className="lbl">{f.label}</span>
                {f.type === 'textarea' ? (
                  <textarea
                    className="textarea"
                    rows={2}
                    value={customDraft[f.key] ?? ''}
                    placeholder={`请输入${f.label}`}
                    onChange={(e) => setCustomDraft({ ...customDraft, [f.key]: e.target.value })}
                    onBlur={commitCustom}
                    onKeyDown={(e) => e.stopPropagation()}
                  />
                ) : f.type === 'select' ? (
                  <select
                    className="select"
                    value={customDraft[f.key] ?? ''}
                    onChange={(e) => {
                      setCustomDraft({ ...customDraft, [f.key]: e.target.value });
                      const next = { ...resource.custom };
                      if (e.target.value) next[f.key] = e.target.value;
                      else delete next[f.key];
                      save({ custom: next });
                    }}
                  >
                    <option value="">（未设置）</option>
                    {(f.options ?? []).map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    className="input"
                    type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'}
                    value={customDraft[f.key] ?? ''}
                    placeholder={f.type === 'url' ? 'https://' : `请输入${f.label}`}
                    onChange={(e) => setCustomDraft({ ...customDraft, [f.key]: e.target.value })}
                    onBlur={commitCustom}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                    }}
                  />
                )}
              </label>
            ))}
          </>
        )}

        <div className="divider" />
        <div className="meta-line">
          <b>创建时间</b>
          <span>
            {fmtDateTime(resource.createdAt)} · {fmtRelative(resource.createdAt)}
          </span>
        </div>
        <div className="meta-line">
          <b>更新时间</b>
          <span>
            {fmtDateTime(resource.updatedAt)} · {fmtRelative(resource.updatedAt)}
          </span>
        </div>
        {resource.siteName && (
          <div className="meta-line">
            <b>来源站点</b>
            <span>{resource.siteName}</span>
          </div>
        )}
        <div className="meta-line">
          <b>录入来源</b>
          <span>{sourceLabel(resource.source)}</span>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          style={{ display: 'none' }}
          onChange={() => toast('如需把本地文件作为资源，请在设置中配置后手动添加', 'info')}
        />
      </div>
    </aside>
  );
}

function VaultOverview({
  stats,
  filterLabel,
  resultCount,
  resources,
  onPickResource,
  onCreate,
  onQuickAdd,
  onClearFilters,
}: {
  stats: Stats;
  filterLabel?: string | null;
  resultCount: number;
  resources: Resource[];
  onPickResource: (resource: Resource) => void;
  onCreate: (kind: ResourceKind) => void;
  onQuickAdd: () => void;
  onClearFilters: () => void;
}) {
  const shortcuts: { kind: ResourceKind; label: string; icon: React.ReactNode }[] = [
    { kind: 'link', label: '网页链接', icon: <Link2 size={14} /> },
    { kind: 'file', label: '本地文件', icon: <FileText size={14} /> },
    { kind: 'note', label: '笔记备忘', icon: <StickyNote size={14} /> },
    { kind: 'secret', label: '凭证订阅', icon: <KeyRound size={14} /> },
  ];

  return (
    <div className="vault-overview">
      <div className="vault-topline">
        <span className="vault-live">
          <span className="vault-live-dot" />
          本地索引
        </span>
        <span className="vault-topline-meta">{stats.total.toString().padStart(2, '0')} RECORDS</span>
      </div>

      <div className="vault-stage">
        <VaultScene resources={resources} onSelect={onPickResource} />
        <div className="vault-stage-hud" aria-hidden="true">
          <span>VAULT / CORE</span>
          <span>LOCAL</span>
        </div>
        <div className="vault-stage-help" aria-hidden="true">
          悬停识别 · 点击定位 · 滚轮推进
        </div>
      </div>

      <div className="vault-copy">
        {filterLabel && resultCount === 0 ? (
          <>
            <h2>这里还没有<br />匹配的资源。</h2>
            <p>{filterLabel}下暂无记录。可以调整筛选，或直接补上一条。</p>
            <button className="vault-filter-clear" onClick={onClearFilters}>
              清除当前筛选 <ArrowUpRight size={12} />
            </button>
          </>
        ) : filterLabel ? (
          <>
            <h2>{resultCount} 条资源<br />已定位。</h2>
            <p>{filterLabel}下共有 {resultCount} 条记录。从左侧列表选择一条查看或编辑。</p>
            <button className="vault-filter-clear" onClick={onClearFilters}>
              查看全部资源 <ArrowUpRight size={12} />
            </button>
          </>
        ) : (
          <>
            <h2>让每个资源<br />都有坐标。</h2>
            <p>链接、文件、笔记与密钥，归档在同一张本地索引里。</p>
          </>
        )}
      </div>

      <div className="vault-index" aria-label="资源类型统计">
        <div>
          <span>WEB</span>
          <b>{stats.links}</b>
        </div>
        <div>
          <span>FILES</span>
          <b>{stats.files}</b>
        </div>
        <div>
          <span>NOTES</span>
          <b>{stats.notes}</b>
        </div>
        <div>
          <span>KEYS</span>
          <b>{stats.secrets}</b>
        </div>
      </div>

      <div className="vault-actions">
        <button className="btn primary" onClick={() => onCreate('link')}>
          <Plus size={14} /> 新建资源
        </button>
        <button className="btn" onClick={onQuickAdd}>
          <Zap size={14} /> 快速添加
        </button>
      </div>

      <div className="vault-kind-grid" role="group" aria-label="按类型新建资源">
        {shortcuts.map((item) => (
          <button key={item.kind} onClick={() => onCreate(item.kind)}>
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      <div className="vault-footnote">离线存储 · 不上传 · 可随时备份</div>
    </div>
  );
}

/**
 * 敏感字段展示控件。
 *
 * 安全约定：
 *  - 默认只显示掩码，不向 UI 暴露明文
 *  - 用户点击「显示」才通过 IPC 请求解密，且仅在内存中短暂存在
 *  - 复制走主进程剪贴板，按设置延时自动清空
 */
function SecretField(props: { resource: Resource; field: 'secretValue' | 'password'; label: string }) {
  const toast = useToast();
  const [plain, setPlain] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const hasValue =
    props.field === 'secretValue'
      ? Boolean(props.resource.secret?.cipherValue)
      : Boolean(props.resource.secret?.cipherPassword);
  const mask =
    props.field === 'secretValue' ? props.resource.secret?.mask : undefined;

  // 切换资源时清掉已解密的明文，避免残留
  useEffect(() => {
    setPlain(null);
  }, [props.resource.id, props.resource.updatedAt]);

  if (!hasValue) {
    return (
      <div className="sb-empty">
        尚未保存{props.label}
      </div>
    );
  }

  const reveal = async () => {
    if (plain) {
      setPlain(null);
      return;
    }
    setBusy(true);
    try {
      const r = await api.revealSecret(props.resource.id);
      const v = r[props.field];
      if (v) {
        setPlain(v);
      } else if (r.failedFields.includes(props.field)) {
        toast('解密失败：数据与当前 Windows 加密密钥不匹配', 'error');
      } else {
        toast(`尚未保存${props.label}`, 'info');
      }
    } catch (e) {
      toast(`解密失败：${(e as Error).message}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    const v = plain ?? (await api.revealSecret(props.resource.id))[props.field];
    if (!v) {
      toast('没有可复制的内容', 'info');
      return;
    }
    const r = await api.writeClipboard(v, true);
    const clearIn = r.clearIn ?? 0;
    toast(
      clearIn > 0 ? `已复制，${clearIn} 秒后自动清空剪贴板` : '已复制到剪贴板',
      'success',
    );
  };

  return (
    <div className="row" style={{ gap: 4 }}>
      <input
        className="input mono"
        readOnly
        value={plain ?? mask ?? '••••••••'}
        placeholder="••••••••"
        style={{ fontSize: 12 }}
        onFocus={() => {
          if (plain) void copy();
        }}
      />
      <button
        className="btn icon sm"
        onClick={reveal}
        disabled={busy}
        title={plain ? '隐藏' : `显示${props.label}`}
      >
        {busy ? <span className="mini-spin" /> : plain ? <EyeOff size={13} /> : <Eye size={13} />}
      </button>
      <button className="btn icon sm" onClick={copy} title="复制（自动清空剪贴板）">
        {plain ? <Check size={13} /> : <Copy size={13} />}
      </button>
    </div>
  );
}

function ShieldIcon() {
  return <span style={{ display: 'inline-flex', alignItems: 'center' }}>🔒</span>;
}

function expiryClass(expiresAt: number | undefined, warnDays = 30): string {
  if (!expiresAt) return '';
  const d = Math.ceil((expiresAt - Date.now()) / 86400000);
  if (d < 0) return 'danger';
  if (d <= 7) return 'danger';
  if (d <= warnDays) return 'warn';
  return '';
}

function sourceLabel(s?: string): string {
  switch (s) {
    case 'quick':
      return '快速录入';
    case 'import':
      return '批量导入';
    case 'clipboard':
      return '剪贴板';
    case 'manual':
      return '手动添加';
    default:
      return '手动添加';
  }
}

export const DetailIcon = CalendarClock;
