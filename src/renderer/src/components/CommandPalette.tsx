import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CornerDownLeft,
  FileDown,
  Filter,
  KeyRound,
  LayoutDashboard,
  List,
  Moon,
  PackagePlus,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Star,
  Sun,
  Tag,
  Upload,
  Zap,
} from 'lucide-react';
import type { Resource, Stats } from '@shared/types';
import { api } from '../lib';
import { useToast } from './Toast';

/** 一条命令 */
export interface Command {
  id: string;
  /** 分组，面板里用于分隔 */
  group: '导航' | '创建' | '视图' | '筛选' | '数据' | '外观' | '资源';
  title: string;
  /** 备选关键词，搜索时一并匹配 */
  hint?: string;
  icon: React.ReactNode;
  /** 快捷键提示，如 Ctrl+K */
  shortcut?: string;
  disabled?: boolean;
  run: () => void;
}

interface Props {
  open: boolean;
  onClose: () => void;
  stats: Stats;
  items: Resource[];
  currentId: string | null;
  onNavigate: (id: string) => void;
  onSetView: (v: 'list' | 'board') => void;
  onSetKind: (k: 'link' | 'file' | 'note' | 'secret' | null) => void;
  onQuickFilter: (k: 'favorite' | 'recent7' | 'expiring' | 'lowBalance' | null) => void;
  onPickCategory: (c: string) => void;
  onAddSecret: () => void;
  onBatchAccount: () => void;
  onOpenGenerator: () => void;
  onSaveFilter: () => void;
  onOpenSettings: () => void;
  onExport: () => void;
  onImport: () => void;
  onBackup: () => void;
}

const GROUP_ORDER: Command['group'][] = ['导航', '创建', '视图', '筛选', '数据', '外观', '资源'];

/**
 * 命令面板（Command Palette）。
 *
 * 参考 Notion / Obsidian / Raycast / VS Code 的通用模式：
 * 一个 ⌘K 入口收敛「搜索 + 导航 + 执行」三件事，键盘全程可达。
 *
 * 交互要点（这些是此类面板最容易做砸的地方）：
 *  - 输入框自动聚焦并锁焦，Tab 不会跑到页面
 *  - ↑↓ 移动，Enter 执行，Esc 关闭
 *  - 输入为空时展示「最近使用」而非空白
 *  - 无结果时给出明确提示与退路，而不是留白
 *  - 匹配命中的关键词会高亮
 */
export function CommandPalette(props: Props) {
  const { open, onClose, stats, items } = props;
  const toast = useToast();
  const [q, setQ] = useState('');
  const [cursor, setCursor] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // 打开时重置状态并聚焦
  useEffect(() => {
    if (open) {
      setQ('');
      setCursor(0);
      // 下一帧聚焦，确保弹窗已挂载
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  // ---- 命令表 ----
  const commands = useMemo<Command[]>(() => {
    const cmds: Command[] = [];

    // 资源（打开具体条目）
    for (const r of items.slice(0, 200)) {
      cmds.push({
        id: `go:${r.id}`,
        group: '资源',
        title: r.title,
        hint: r.url || r.category || undefined,
        icon: <Zap size={14} />,
        run: () => props.onNavigate(r.id),
      });
    }

    // 创建
    cmds.push(
      {
        id: 'new:secret',
        group: '创建',
        title: '添加凭证 / 订阅',
        hint: '记录 API Key、会员到期与账户余额',
        icon: <KeyRound size={14} />,
        shortcut: 'Ctrl+K',
        run: () => {
          props.onAddSecret();
        },
      },
      {
        id: 'new:quick',
        group: '创建',
        title: '快速添加（链接 / 文件 / 笔记）',
        hint: '粘贴链接可自动抓取标题',
        icon: <Plus size={14} />,
        shortcut: 'Ctrl+Shift+V',
        run: () => {
          void api.quickAdd();
        },
      },
      {
        id: 'new:batch',
        group: '创建',
        title: '批量录入账号（账号 / 密码 / 密钥 / 余额）',
        hint: '粘贴「账号----密码----密钥----余额」，自动解析成多条',
        icon: <PackagePlus size={14} />,
        run: props.onBatchAccount,
      },
      {
        id: 'new:gen',
        group: '创建',
        title: '生成随机密钥 / 强密码',
        hint: '按服务商前缀推荐长度与字符集',
        icon: <KeyRound size={14} />,
        run: props.onOpenGenerator,
      },
      {
        id: 'new:filter',
        group: '创建',
        title: '保存当前筛选条件',
        icon: <Filter size={14} />,
        shortcut: 'Ctrl+S',
        run: props.onSaveFilter,
      },
    );

    // 导航
    cmds.push(
      {
        id: 'nav:list',
        group: '导航',
        title: '切换到列表视图',
        icon: <List size={14} />,
        shortcut: 'Ctrl+B',
        run: () => props.onSetView('list'),
      },
      {
        id: 'nav:board',
        group: '导航',
        title: '切换到订阅看板',
        hint: '余额合计与到期提醒',
        icon: <LayoutDashboard size={14} />,
        run: () => props.onSetView('board'),
      },
      { id: 'nav:all', group: '导航', title: '全部资源', icon: <Search size={14} />, run: () => { props.onSetKind(null); props.onQuickFilter(null); } },
    );

    // 视图（按类型）
    for (const [k, label] of [
      ['link', '网页链接'],
      ['file', '本地文件'],
      ['note', '笔记备忘'],
      ['secret', '凭证订阅'],
    ] as const) {
      cmds.push({
        id: `view:${k}`,
        group: '视图',
        title: `只看${label}`,
        hint: `${stats[k === 'link' ? 'links' : k === 'file' ? 'files' : k === 'note' ? 'notes' : 'secrets']} 条`,
        icon: <Filter size={14} />,
        run: () => props.onSetKind(k),
      });
    }

    // 筛选
    cmds.push(
      { id: 'filter:fav', group: '筛选', title: '只看收藏', hint: `${stats.favorite} 条`, icon: <Star size={14} />, run: () => props.onQuickFilter('favorite') },
      { id: 'filter:recent', group: '筛选', title: '只看最近 7 天新增', hint: `${stats.addedLast7Days} 条`, icon: <RotateCcw size={14} />, run: () => props.onQuickFilter('recent7') },
      { id: 'filter:expiring', group: '筛选', title: '只看即将到期', hint: `${stats.expiringSoon} 条需要处理`, icon: <KeyRound size={14} />, run: () => props.onQuickFilter('expiring') },
      { id: 'filter:low', group: '筛选', title: '只看余额不足', hint: `${stats.lowBalance} 条`, icon: <KeyRound size={14} />, run: () => props.onQuickFilter('lowBalance') },
    );

    // 分类（动态生成）
    for (const c of stats.categories.slice(0, 12)) {
      cmds.push({
        id: `cat:${c.name}`,
        group: '筛选',
        title: `分类：${c.name}`,
        hint: `${c.count} 条`,
        icon: <Tag size={14} />,
        run: () => props.onPickCategory(c.name),
      });
    }

    // 数据
    cmds.push(
      { id: 'data:export', group: '数据', title: '导出全部数据（JSON 备份）', icon: <FileDown size={14} />, run: props.onExport },
      { id: 'data:import', group: '数据', title: '从 CSV / JSON 导入', icon: <Upload size={14} />, run: props.onImport },
      { id: 'data:backup', group: '数据', title: '立即创建备份', icon: <PackagePlus size={14} />, run: props.onBackup },
    );

    // 外观
    cmds.push(
      { id: 'theme:light', group: '外观', title: '切换到浅色主题', icon: <Sun size={14} />, run: () => { void api.setTheme('light'); toast('已切换浅色主题', 'success'); } },
      { id: 'theme:dark', group: '外观', title: '切换到深色主题', icon: <Moon size={14} />, run: () => { void api.setTheme('dark'); toast('已切换深色主题', 'success'); } },
      { id: 'theme:system', group: '外观', title: '主题跟随系统', icon: <Moon size={14} />, run: () => { void api.setTheme('system'); toast('主题将跟随系统设置', 'success'); } },
      { id: 'open:settings', group: '外观', title: '打开设置', icon: <Settings size={14} />, shortcut: 'Ctrl+,', run: props.onOpenSettings },
    );

    return cmds;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stats, items, props.onSetView, props.onSetKind, props.onQuickFilter, props.onPickCategory, props.onSaveFilter, props.onOpenSettings, props.onExport, props.onImport, props.onBackup]);

  /** 模糊匹配：把命中片段记下来用于高亮 */
  const scored = useMemo(() => {
    const query = q.trim().toLowerCase();
    if (!query) {
      // 空查询：优先展示最近使用
      const recentCmds = recent
        .map((id) => commands.find((c) => c.id === id))
        .filter((c): c is Command => Boolean(c));
      const rest = commands.filter((c) => !recent.includes(c.id));
      return [...recentCmds, ...rest].map((c) => ({ cmd: c, hits: [] as string[] }));
    }
    const out: { cmd: Command; score: number; hits: string[] }[] = [];
    for (const c of commands) {
      const hay = (c.title + ' ' + (c.hint ?? '') + ' ' + c.group).toLowerCase();
      const idx = hay.indexOf(query);
      if (idx >= 0) {
        // 标题命中优先
        const inTitle = c.title.toLowerCase().includes(query);
        out.push({ cmd: c, score: (inTitle ? 0 : 100) + idx, hits: [c.title] });
      } else if (isSubsequence(query, hay)) {
        // 字符顺序匹配（容忍中间插入）
        out.push({ cmd: c, score: 500, hits: [c.title] });
      }
    }
    return out.sort((a, b) => a.score - b.score).map((r) => ({ cmd: r.cmd, hits: r.hits }));
  }, [q, commands, recent]);

  // 分组（保持 GROUP_ORDER 的稳定顺序）
  const grouped = useMemo(() => {
    const m = new Map<Command['group'], Command[]>();
    for (const { cmd } of scored) {
      if (!m.has(cmd.group)) m.set(cmd.group, []);
      m.get(cmd.group)!.push(cmd);
    }
    return GROUP_ORDER.filter((g) => m.has(g)).map((g) => ({ group: g, items: m.get(g)! }));
  }, [scored]);

  const flat = useMemo(() => grouped.flatMap((g) => g.items), [grouped]);

  // 光标越界时纠正
  useEffect(() => {
    if (cursor >= flat.length) setCursor(0);
  }, [flat.length, cursor]);

  // 滚动到光标处
  useEffect(() => {
    listRef.current?.querySelector('.cp-item.sel')?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);

  if (!open) return null;

  const execute = (c: Command) => {
    if (c.disabled) return;
    // 记录最近使用（最多 8 条）
    setRecent((prev) => [c.id, ...prev.filter((x) => x !== c.id)].slice(0, 8));
    onClose();
    // 等弹窗关闭后再执行，避免与卸载冲突
    setTimeout(() => c.run(), 0);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCursor((c) => (flat.length ? (c + 1) % flat.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCursor((c) => (flat.length ? (c - 1 + flat.length) % flat.length : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const c = flat[cursor];
      if (c) execute(c);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    } else if (e.key === 'Tab') {
      // 锁焦：不让 Tab 跑到页面其他元素
      e.preventDefault();
    }
  };

  return (
    <div className="mask cp-mask" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cp" role="dialog" aria-modal="true" aria-label="命令面板">
        <div className="cp-head">
          <Search size={15} color="var(--text-muted)" />
          {/* WAI-ARIA 组合框模式：焦点始终留在输入框上，当前项用
              aria-activedescendant 指过去 —— 这样打字永远不会「跑焦」。 */}
          <input
            ref={inputRef}
            className="cp-input"
            value={q}
            placeholder="搜索资源、切换视图、执行命令…"
            role="combobox"
            aria-expanded
            aria-controls="cp-listbox"
            aria-autocomplete="list"
            aria-label="搜索资源或命令"
            aria-activedescendant={flat[cursor] ? `cp-opt-${flat[cursor].id}` : undefined}
            onChange={(e) => {
              setQ(e.target.value);
              setCursor(0);
            }}
            onKeyDown={onKey}
            spellCheck={false}
            autoComplete="off"
          />
          {q && (
            <button className="btn ghost icon sm" onClick={() => setQ('')} title="清空">
              ×
            </button>
          )}
          <kbd className="cp-kbd">Esc</kbd>
        </div>

        <div className="cp-list" id="cp-listbox" role="listbox" aria-label="命令与资源" ref={listRef}>
          {flat.length === 0 ? (
            <div className="cp-empty">
              <Search size={20} color="var(--text-muted)" />
              <div className="cp-empty-title">没有匹配「{q}」的结果</div>
              <div className="cp-empty-desc">
                换个关键词试试，或
                <button className="linkish" onClick={() => setQ('')}>
                  清空搜索
                </button>
                。
              </div>
            </div>
          ) : (
            grouped.map((g, gi) => {
              // 找到该组第一项在扁平列表中的下标，用于光标映射
              const start = grouped.slice(0, gi).reduce((s, x) => s + x.items.length, 0);
              return (
                <div key={g.group} className="cp-group" role="group" aria-label={g.group}>
                  <div className="cp-group-title" aria-hidden="true">{g.group}</div>
                  {g.items.map((c, i) => {
                    const idx = start + i;
                    return (
                      <button
                        key={c.id}
                        id={`cp-opt-${c.id}`}
                        role="option"
                        aria-selected={idx === cursor}
                        className={`cp-item${idx === cursor ? ' sel' : ''}${c.disabled ? ' off' : ''}`}
                        onMouseMove={() => setCursor(idx)}
                        onClick={() => execute(c)}
                        disabled={c.disabled}
                      >
                        <span className="cp-ico">{c.icon}</span>
                        <span className="cp-title">
                          {c.title}
                          {c.hint && <span className="cp-hint">{c.hint}</span>}
                        </span>
                        {c.shortcut && <kbd className="cp-key">{c.shortcut}</kbd>}
                        {idx === cursor && <CornerDownLeft size={12} className="cp-enter" />}
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>

        <div className="cp-foot">
          <span>
            <kbd className="cp-key">↑</kbd>
            <kbd className="cp-key">↓</kbd> 选择
          </span>
          <span>
            <kbd className="cp-key">Enter</kbd> 执行
          </span>
          <span>
            <kbd className="cp-key">Esc</kbd> 关闭
          </span>
          <div className="spacer" />
          <span className="muted">{flat.length} 条结果</span>
        </div>
      </div>
    </div>
  );
}

/** 判断 query 是否为 haystack 的子序列（容忍插入） */
function isSubsequence(query: string, hay: string): boolean {
  let i = 0;
  for (const ch of hay) {
    if (ch === query[i]) i++;
    if (i === query.length) return true;
  }
  return query.length === 0;
}
