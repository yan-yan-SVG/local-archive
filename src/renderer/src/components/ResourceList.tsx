import { memo, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckSquare,
  FileText,
  KeyRound,
  Link2,
  Plus,
  Square,
  StickyNote,
  Star,
} from 'lucide-react';
import type { FilterQuery, Resource, ResourceKind } from '@shared/types';
import { fmtMoney, fmtTime } from '../lib';
import { ExpiryBadge, ProviderBadge } from './SubscriptionBoard';

interface Props {
  items: Resource[];
  selected: Set<string>;
  currentId: string | null;
  sortBy: NonNullable<FilterQuery['sortBy']>;
  sortOrder: NonNullable<FilterQuery['sortOrder']>;
  onSort: (field: NonNullable<FilterQuery['sortBy']>) => void;
  onToggleSelect: (id: string, shiftKey: boolean) => void;
  onToggleAll: () => void;
  onActivate: (id: string) => void;
  onContextMenu: (e: React.MouseEvent, id: string) => void;
  onOpen: (r: Resource) => void;
  createKind?: ResourceKind | null;
  onCreate?: (kind: ResourceKind) => void;
}

const Row = memo(function Row({
  r,
  selected,
  cur,
  tabbable,
  onToggleSelect,
  onActivate,
  onContextMenu,
  onOpen,
}: {
  r: Resource;
  selected: boolean;
  cur: boolean;
  tabbable: boolean;
  onToggleSelect: Props['onToggleSelect'];
  onActivate: Props['onActivate'];
  onContextMenu: Props['onContextMenu'];
  onOpen: Props['onOpen'];
}) {
  const kindIcon =
    r.kind === 'link' ? (
      <Link2 size={13} />
    ) : r.kind === 'file' ? (
      <FileText size={13} />
    ) : r.kind === 'secret' ? (
      <KeyRound size={13} />
    ) : (
      <StickyNote size={13} />
    );

  const isSecret = r.kind === 'secret';
  const cred = r.credential;
  const hasKey = Boolean(r.secret?.mask);
  const usedBy = cred?.usedBy ?? [];

  return (
    <div
      className={`list-row${selected ? ' sel' : ''}${cur ? ' cur' : ''}`}
      role="option"
      aria-selected={selected}
      tabIndex={tabbable ? 0 : -1}
      onKeyDown={(e) => {
        // 方向键在行间移动焦点（roving），Enter 打开，空格勾选 —— 让键盘可达
        const wrap = (e.currentTarget as HTMLElement).closest('.list-wrap');
        const rows = wrap ? Array.from(wrap.querySelectorAll<HTMLElement>('.list-row')) : [];
        const i = rows.indexOf(e.currentTarget as HTMLElement);
        const focusAt = (n: number) => {
          const t = rows[Math.max(0, Math.min(rows.length - 1, n))];
          t?.focus();
        };
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          focusAt(i + 1);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          focusAt(i - 1);
        } else if (e.key === 'Home') {
          e.preventDefault();
          focusAt(0);
        } else if (e.key === 'End') {
          e.preventDefault();
          focusAt(rows.length - 1);
        } else if (e.key === 'Enter') {
          e.preventDefault();
          onActivate(r.id);
        } else if (e.key === ' ') {
          e.preventDefault();
          onToggleSelect(r.id, false);
        }
      }}
      onMouseDown={(e) => {
        if (e.button === 0) onToggleSelect(r.id, e.shiftKey);
      }}
      onDoubleClick={() => onActivate(r.id)}
      onContextMenu={(e) => onContextMenu(e, r.id)}
      title={r.description || r.notes || r.title}
    >
        <span onClick={(e) => e.stopPropagation()}>
          <input
            type="checkbox"
            checked={selected}
            onChange={() => onToggleSelect(r.id, false)}
            aria-label={`选择 ${r.title}`}
          />
        </span>
        {isSecret ? (
          <span className="kind-ico secret" onClick={() => onOpen(r)} title="编辑凭证">
            <ProviderBadge provider={cred?.provider} size={17} />
          </span>
        ) : (
          <span className={`kind-ico ${r.kind}`} onClick={() => onOpen(r)} title="打开">
            {kindIcon}
          </span>
        )}
        <span className="cell-t">
          {r.favorite && (
            <span className="fav" title="收藏">
              <Star size={11} fill="currentColor" />
            </span>
          )}
          <span className="t-title">{r.title}</span>
          {isSecret && (
            <>
              {hasKey ? (
                <span className="key-mask" title={`密钥：${r.secret!.mask}`}>
                  {r.secret!.mask}
                </span>
              ) : (
                <span className="key-mask missing" title="尚未填写密钥">
                  未填密钥
                </span>
              )}
              {cred?.username && <span className="user-hint">{cred.username}</span>}
              {usedBy.length > 0 && (
                <span className="usage-count" title={`使用中：${usedBy.join('、')}`}>
                  {usedBy.length} 使用中
                </span>
              )}
            </>
          )}
        </span>
        <span className="cell-m" title={r.category || ''}>
          {r.category || '—'}
        </span>
        <span className="cell-m" title={r.tags.join('、')}>
          {r.tags.length ? r.tags.join('、') : '—'}
        </span>
        <span className="cell-m" title={r.url || r.filePath || ''}>
          {isSecret ? (
            <span className="cred-cell">
              {cred?.balance !== undefined ? (
                <span
                  className={`bal${cred.balance <= 0 ? ' danger' : ''}`}
                  title={`余额 ${fmtMoney(cred.balance, cred.currency)}`}
                >
                  {fmtMoney(cred.balance, cred.currency)}
                </span>
              ) : (
                <span className="muted">余额未填</span>
              )}
              <ExpiryBadge resource={r} />
            </span>
          ) : (
            r.url || r.filePath || '—'
          )}
        </span>
        <span className="cell-m">{fmtTime(r.updatedAt)}</span>
    </div>
  );
});

/** 首屏入场动画是否已经播过（模块级：应用生命周期内只播一次，切视图也不重播） */
let entryAnimDone = false;

export function ResourceList(props: Props) {
  const { items, selected, currentId, sortBy, sortOrder } = props;
  const allSelected = items.length > 0 && items.every((r) => selected.has(r.id));

  /**
   * 入场动画只在应用启动后播放一次。
   * 行元素在每次筛选、排序、翻页时都会重建，而 `animation` 是跟着元素走的 ——
   * 不设这个闸门，每敲一个字符都会重放一遍错峰上浮，看起来像列表在闪。
   * 模块级标记而不是组件内 state：切到看板再切回来也不该重播。
   */
  const [booted, setBooted] = useState(entryAnimDone);
  useEffect(() => {
    if (booted) return;
    // 等首屏那一轮播完（最长 80ms 延迟 + 240ms 时长）再摘掉动画，避免中途截断
    const t = window.setTimeout(() => {
      entryAnimDone = true;
      setBooted(true);
    }, 420);
    return () => window.clearTimeout(t);
  }, [booted]);

  const head = (field: NonNullable<FilterQuery['sortBy']>, label: string, cls = '') => (
    <div
      className={`sortable ${cls}`}
      onClick={() => props.onSort(field)}
      title={`按${label}排序`}
    >
      {label}
      {sortBy === field && (sortOrder === 'asc' ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
    </div>
  );

  if (items.length === 0) {
    return (
      <div className={`list-wrap${booted ? ' rows-booted' : ''}`}>
        <div className="list-head">
          <span onClick={props.onToggleAll} title="全选 / 取消全选" style={{ cursor: 'pointer', display: 'flex' }}>
            {allSelected ? <CheckSquare size={13} /> : <Square size={13} />}
          </span>
          <span />
          {head('title', '标题')}
          {head('category', '分类')}
          <span>标签</span>
          <span>链接 / 路径</span>
          {head('updatedAt', '更新时间')}
        </div>
        <div className="empty">
          <FileText size={30} opacity={0.45} />
          <div className="big">没有匹配的资源</div>
          <div style={{ fontSize: 12 }}>
            试试调整筛选条件，或按 <span className="kbd">Ctrl</span> +{' '}
            <span className="kbd">Shift</span> + <span className="kbd">V</span> 快速添加
          </div>
          {props.createKind && props.onCreate && (
            <button
              className="btn primary sm"
              style={{ marginTop: 12 }}
              onClick={() => props.onCreate!(props.createKind!)}
            >
              <Plus size={13} /> 添加{resourceKindLabel(props.createKind)}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`list-wrap${booted ? ' rows-booted' : ''}`}
      role="listbox"
      aria-multiselectable="true"
      aria-label="资源列表"
    >
      <div className="list-head">
        <span onClick={props.onToggleAll} title="全选 / 取消全选" style={{ cursor: 'pointer', display: 'flex' }}>
          {allSelected ? <CheckSquare size={13} /> : <Square size={13} />}
        </span>
        <span />
        {head('title', '标题')}
        {head('category', '分类')}
        <span>标签</span>
        <span>链接 / 路径</span>
        {head('updatedAt', '更新时间')}
      </div>
      {items.map((r, i) => (
        <Row
          key={r.id}
          r={r}
          selected={selected.has(r.id)}
          cur={currentId === r.id}
          tabbable={currentId === r.id || (currentId === null && i === 0)}
          onToggleSelect={props.onToggleSelect}
          onActivate={props.onActivate}
          onContextMenu={props.onContextMenu}
          onOpen={props.onOpen}
        />
      ))}
    </div>
  );
}

function resourceKindLabel(kind: ResourceKind): string {
  return { link: '网页链接', file: '本地文件', note: '笔记备忘', secret: '凭证订阅' }[kind];
}
