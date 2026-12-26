import { useState } from 'react';
import {
  Bookmark,
  Clock,
  FileText,
  Folder,
  KeyRound,
  Link2,
  Pencil,
  PackagePlus,
  Plus,
  Star,
  StickyNote,
  Trash2,
  Wallet,
} from 'lucide-react';
import type { ResourceKind, Stats } from '@shared/types';
import type { Query } from '../lib';

export type QuickKey = 'favorite' | 'recent7' | 'expiring' | 'lowBalance' | null;
export type KindKey = 'link' | 'file' | 'note' | 'secret' | null;

interface Props {
  stats: Stats;
  query: Query;
  activeCat: string | null;
  activeTags: string[];
  activeQuick: QuickKey;
  activeKind: KindKey;
  onPickCategory: (c: string | null) => void;
  onPickKind: (k: KindKey) => void;
  onToggleTag: (t: string) => void;
  onQuickFilter: (kind: QuickKey) => void;
  onRenameCategory: (from: string, to: string) => void;
  onDeleteCategory: (name: string) => void;
  onRenameTag: (from: string, to: string) => void;
  onDeleteTag: (name: string) => void;
  onAddSecret: () => void;
  onNewResource: (kind: ResourceKind) => void;
  onBatchAccount: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

export function Sidebar(props: Props) {
  const { stats, activeCat, activeTags, onPickCategory, onPickKind, onToggleTag } = props;
  const [editCat, setEditCat] = useState<{ name: string; value: string } | null>(null);
  const [editTag, setEditTag] = useState<{ name: string; value: string } | null>(null);

  const kinds: { key: KindKey & string; label: string; count: number; icon: React.ReactNode }[] = [
    { key: 'link', label: '网页链接', count: stats.links, icon: <Link2 size={14} /> },
    { key: 'file', label: '本地文件', count: stats.files, icon: <FileText size={14} /> },
    { key: 'note', label: '笔记备忘', count: stats.notes, icon: <StickyNote size={14} /> },
    { key: 'secret', label: '凭证订阅', count: stats.secrets, icon: <KeyRound size={14} /> },
  ];

  return (
    <aside className={`sidebar${props.collapsed ? ' collapsed' : ''}`}>
      <button
        className="side-collapse"
        onClick={props.onToggleCollapse}
        title={props.collapsed ? '展开侧栏' : '收起侧栏'}
        aria-label={props.collapsed ? '展开侧栏' : '收起侧栏'}
      >
        {props.collapsed ? '»' : '«'}
      </button>
      <div className="side-scroll">
        <div className="side-group-title">概览</div>
        <div
          className={`side-item${
            activeCat === null &&
            !activeTags.length &&
            !props.activeQuick &&
            props.activeKind === null
              ? ' active'
              : ''
          }`}
          onClick={() => {
            onPickCategory(null);
          }}
        >
          <Bookmark size={14} />
          <span className="name">全部资源</span>
          <span className="cnt">{stats.total}</span>
        </div>
        <div
          className={`side-item${props.activeQuick === 'favorite' ? ' active' : ''}`}
          onClick={() =>
            props.onQuickFilter(props.activeQuick === 'favorite' ? null : 'favorite')
          }
        >
          <Star size={14} />
          <span className="name">收藏</span>
          <span className="cnt">{stats.favorite}</span>
        </div>
        <div
          className={`side-item${props.activeQuick === 'recent7' ? ' active' : ''}`}
          onClick={() =>
            props.onQuickFilter(props.activeQuick === 'recent7' ? null : 'recent7')
          }
        >
          <Clock size={14} />
          <span className="name">最近 7 天</span>
          <span className="cnt">{stats.addedLast7Days}</span>
        </div>

        {/* ---- 凭证与订阅：带提醒角标的高优先区 ---- */}
        <div className="side-group-title">
          <KeyRound size={12} />
          <span>凭证与订阅</span>
        </div>
        <div
          className={`side-item${
            props.activeQuick === 'expiring' || props.activeKind === 'secret' ? ' active' : ''
          }`}
          onClick={() => onPickKind('secret')}
        >
          <KeyRound size={14} />
          <span className="name">全部凭证</span>
          <span className="cnt">{stats.secrets}</span>
        </div>
        {stats.expiringSoon > 0 && (
          <div
            className={`side-item alert${props.activeQuick === 'expiring' ? ' active' : ''}`}
            onClick={() => props.onQuickFilter(props.activeQuick === 'expiring' ? null : 'expiring')}
            title="即将到期或已过期的订阅"
          >
            <Clock size={14} />
            <span className="name">即将到期</span>
            <span className="cnt danger">{stats.expiringSoon}</span>
          </div>
        )}
        {stats.lowBalance > 0 && (
          <div
            className={`side-item alert${props.activeQuick === 'lowBalance' ? ' active' : ''}`}
            onClick={() =>
              props.onQuickFilter(props.activeQuick === 'lowBalance' ? null : 'lowBalance')
            }
            title="余额不足的账户"
          >
            <Wallet size={14} />
            <span className="name">余额不足</span>
            <span className="cnt warn">{stats.lowBalance}</span>
          </div>
        )}
        <div className="side-add-row">
          <button className="side-add" onClick={props.onAddSecret} title="添加凭证或订阅 (Ctrl+K)">
            <Plus size={13} /> 添加凭证
          </button>
          <button
            className="side-add alt"
            onClick={props.onBatchAccount}
            title="批量粘贴「账号----密码----密钥----余额」文本，一次录入多条"
          >
            <PackagePlus size={13} />
          </button>
        </div>

        <div className="side-group-title">类型</div>
        {kinds.map((k) => (
          <div
            key={k.key}
            className={`side-item${
              props.activeKind === k.key && !activeCat && !activeTags.length && !props.activeQuick
                ? ' active'
                : ''
            }`}
            onClick={() => onPickKind(props.activeKind === k.key ? null : k.key)}
          >
            {k.icon}
            <span className="name">{k.label}</span>
            <button
              className="type-add"
              title={`添加${k.label}`}
              aria-label={`添加${k.label}`}
              onClick={(e) => {
                e.stopPropagation();
                props.onNewResource(k.key);
              }}
            >
              <Plus size={12} />
            </button>
            <span className="cnt">{k.count}</span>
          </div>
        ))}

        <div className="side-group-title">
          <Folder size={12} />
          <span>分类</span>
        </div>
        {stats.categories.length === 0 && (
          <div className="side-item muted" style={{ cursor: 'default' }}>
            <span className="name" style={{ fontSize: 12 }}>
              暂无分类，可在详情中填写
            </span>
          </div>
        )}
        {stats.categories.map((c) =>
          editCat?.name === c.name ? (
            <div key={c.name} className="side-item active">
              <Folder size={13} />
              <input
                className="input"
                style={{ height: 21, fontSize: 12 }}
                autoFocus
                value={editCat.value}
                onChange={(e) => setEditCat({ ...editCat, value: e.target.value })}
                onBlur={() => {
                  if (editCat.value.trim() && editCat.value !== c.name)
                    props.onRenameCategory(c.name, editCat.value.trim());
                  setEditCat(null);
                }}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                  if (e.key === 'Escape') setEditCat(null);
                }}
              />
            </div>
          ) : (
            <div
              key={c.name}
              className={`side-item${activeCat === c.name ? ' active' : ''}`}
              onClick={() => onPickCategory(activeCat === c.name ? null : c.name)}
              onDoubleClick={() => setEditCat({ name: c.name, value: c.name })}
            >
              <Folder size={13} />
              <span className="name">{c.name}</span>
              <span className="cnt">{c.count}</span>
              <span className="ops">
                <button
                  title="重命名分类"
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditCat({ name: c.name, value: c.name });
                  }}
                >
                  <Pencil size={12} />
                </button>
                <button
                  title="删除分类"
                  onClick={(e) => {
                    e.stopPropagation();
                    props.onDeleteCategory(c.name);
                  }}
                >
                  <Trash2 size={12} />
                </button>
              </span>
            </div>
          ),
        )}

        <div className="side-group-title">
          <span>标签</span>
          <span className="badge-count" style={{ marginLeft: 'auto' }}>
            {stats.tags.length}
          </span>
        </div>
        <div className="tag-cloud">
          {stats.tags.length === 0 && (
            <span className="muted" style={{ fontSize: 12, padding: 2 }}>
              暂无标签
            </span>
          )}
          {stats.tags.map((t) => (
            <span
              key={t.name}
              className={`tag-chip${activeTags.includes(t.name) ? ' on' : ''}`}
              title={`${t.name}（${t.count}）· 单击筛选，双击重命名`}
              onClick={() => onToggleTag(t.name)}
              onDoubleClick={() => setEditTag({ name: t.name, value: t.name })}
              onContextMenu={(e) => {
                e.preventDefault();
                const val = window.prompt('重命名标签（所有同标签资源同步修改）', t.name);
                if (val && val.trim() && val !== t.name) props.onRenameTag(t.name, val.trim());
              }}
            >
              <span>{t.name}</span>
              <span className="badge-count">{t.count}</span>
            </span>
          ))}
        </div>
        {editTag && (
          <div className="row" style={{ padding: '6px 6px 0' }}>
            <input
              className="input"
              style={{ height: 24 }}
              autoFocus
              value={editTag.value}
              onChange={(e) => setEditTag({ ...editTag, value: e.target.value })}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                if (e.key === 'Escape') setEditTag(null);
              }}
              onBlur={() => {
                if (editTag.value.trim() && editTag.value !== editTag.name)
                  props.onRenameTag(editTag.name, editTag.value.trim());
                setEditTag(null);
              }}
            />
          </div>
        )}
      </div>

      <div className="side-foot">
        <div>
          共 {stats.total} 条 · 今日新增 {stats.addedToday}
        </div>
        <div>数据体积 {formatBytes(stats.storageBytes)}</div>
      </div>
    </aside>
  );
}

function formatBytes(n: number): string {
  if (!n) return '0 B';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}
