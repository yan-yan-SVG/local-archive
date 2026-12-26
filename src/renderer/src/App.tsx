import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Copy,
  Download,
  DownloadCloud,
  FileDown,
  FileUp,
  FolderInput,
  KeyRound,
  LayoutDashboard,
  List,
  Pin,
  PinOff,
  Plus,
  Save,
  Search,
  Settings as SettingsIcon,
  Star,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  FilterQuery,
  ProviderPreset,
  Resource,
  ResourceKind,
  SavedFilter,
  SubscriptionDashboard,
} from '@shared/types';
import {
  api,
  applyAppearance,
  applyMotion,
  copyText,
  debounce,
  emptyQuery,
  fmtDateTime,
  primeSystemAccent,
  type Query,
} from './lib';
import { withViewTransition } from './lib/viewTransition';
import { ToastProvider, useToast } from './components/Toast';
import { ContextMenu, type MenuEntry } from './components/ContextMenu';
import { Modal } from './components/Modal';
import { Sidebar, type KindKey, type QuickKey } from './components/Sidebar';
import { ResourceList } from './components/ResourceList';
import { DetailPanel } from './components/DetailPanel';
import { SecretEditor } from './components/SecretEditor';
import { ResourceEditor } from './components/ResourceEditor';
import { SubscriptionBoard } from './components/SubscriptionBoard';
import { BootSkeleton } from './components/BootSkeleton';
import { CommandPalette } from './components/CommandPalette';
import { GeneratorDialog } from './components/GeneratorDialog';
import { BatchAccountDialog } from './components/BatchAccountDialog';
import { BrandMark } from './components/BrandMark';

type Dialog =
  | { kind: 'none' }
  | { kind: 'saveFilter' }
  | { kind: 'tags'; mode: 'add' | 'remove' }
  | { kind: 'category'; mode: 'set' }
  | { kind: 'delete' }
  | { kind: 'import' }
  | { kind: 'dateRange' }
  | { kind: 'secret'; resource: Resource | null }
  | { kind: 'resource'; resourceKind: 'link' | 'file' | 'note' }
  | { kind: 'extendExpiry' }
  | { kind: 'generator'; prefix?: string }
  | { kind: 'batchAccount' }
  | { kind: 'palette' };

function Main() {
  const toast = useToast();
  const [query, setQuery] = useState<Query>(emptyQuery);
  const [items, setItems] = useState<Resource[]>([]);
  const [stats, setStats] = useState<Awaited<ReturnType<typeof api.getStats>> | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [filters, setFilters] = useState<SavedFilter[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [activeCat, setActiveCat] = useState<string | null>(null);
  const [activeTags, setActiveTags] = useState<string[]>([]);
  const [activeQuick, setActiveQuick] = useState<QuickKey>(null);
  const [activeKind, setActiveKind] = useState<KindKey>(null);
  const [dialog, setDialog] = useState<Dialog>({ kind: 'none' });
  const [menu, setMenu] = useState<{ x: number; y: number; id: string | null } | null>(null);
  const [searchInput, setSearchInput] = useState('');
  /**
   * 导航历史栈（Notion / Obsidian 的 Ctrl+[ / Ctrl+] 模式）。
   * 记录「进入某条资源」的顺序，支持后退与前进。
   */
  const [navHistory, setNavHistory] = useState<string[]>([]);
  const [navCursor, setNavCursor] = useState(-1);
  // navCursorRef 是 navCursor 的镜像，供 setState 回调内同步读取
  const [presets, setPresets] = useState<ProviderPreset[]>([]);
  const [dashboard, setDashboard] = useState<SubscriptionDashboard | null>(null);
  /** 主区视图：列表 / 订阅看板 */
  const [mainView, setMainView] = useState<'list' | 'board'>('list');
  const [loaded, setLoaded] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const lastClickedId = useRef<string | null>(null);
  /** navCursor 的镜像，供 setState 回调内读取当前值（避免闭包过期） */
  const navCursorRef = useRef(-1);
  /** 从生成器拿到、待填入凭证编辑框的密钥 */
  const [pendingSecret, setPendingSecret] = useState<string | null>(null);

  // ---------- 数据加载 ----------
  const buildFilter = useCallback((): FilterQuery => {
    const warnDays = settings?.expiryWarnDays ?? 30;
    const lowThreshold = settings?.lowBalanceThreshold ?? 10;
    return {
      text: query.text || undefined,
      categories: activeCat ? [activeCat] : undefined,
      tags: activeTags.length ? activeTags : undefined,
      tagMode: query.tagMode,
      favorite: activeQuick === 'favorite' ? true : undefined,
      kind:
        activeKind ??
        (activeQuick === 'expiring' || activeQuick === 'lowBalance' ? 'secret' : undefined),
      expiringWithinDays: activeQuick === 'expiring' ? warnDays : undefined,
      balanceBelow: activeQuick === 'lowBalance' ? lowThreshold : undefined,
      from: activeQuick === 'recent7' ? Date.now() - 7 * 86400000 : query.from,
      to: query.to,
      dateField: query.dateField,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
    };
  }, [query, activeCat, activeTags, activeQuick, activeKind, settings]);

  const reload = useCallback(async () => {
    const [list, st, fs, board] = await Promise.all([
      api.listResources(buildFilter()),
      api.getStats(),
      api.listFilters(),
      api.getDashboard(),
    ]);
    setItems(list);
    setStats(st);
    setFilters(fs);
    setDashboard(board);
  }, [buildFilter]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // 分类/类型/标签变化后，旧资源可能已不在当前结果集中。
  // 详情面板不能继续显示已经离开筛选范围的记录。
  useEffect(() => {
    if (currentId && !items.some((item) => item.id === currentId)) {
      setCurrentId(null);
    }
  }, [currentId, items]);

  useEffect(() => {
    api.onDataChanged(() => {
      void reload();
    });
    api.onToast((msg, kind) => toast(msg, kind));
    // 外观改动可能来自设置窗口（主题 / 材质 / OLED / 强调色），统一重读设置再应用
    api.onThemeChanged(() => {
      void api.getSettings().then((s) => {
        setSettings(s);
        applyAppearance(s);
      });
    });
    api.onClipboardCleared(() => {
      toast('剪贴板中的敏感内容已自动清空', 'info');
      setCurrentId((id) => (id ? id : null));
    });
    // 从系统通知点进来：直接落到订阅看板，用户点通知就是为了处理到期项
    api.onFocusAlerts(() => {
      setActiveKind('secret');
      setActiveCat(null);
      setActiveTags([]);
      setActiveQuick(null);
      withViewTransition('board', () => setMainView('board'));
    });
  }, [reload, toast]);

  useEffect(() => {
    void (async () => {
      const [s, p] = await Promise.all([api.getSettings(), api.getPresets()]);
      setSettings(s);
      setPresets(p);
      // 强调色来自系统，先取回来再应用外观，避免首帧用错色再跳一下
      await primeSystemAccent();
      applyAppearance(s);
      applyMotion(s.motionLevel);
      await api.setTheme(s.theme);
      setLoaded(true);
    })();
  }, []);

  // 搜索防抖
  const pushSearch = useMemo(
    () =>
      debounce((text: string) => {
        setQuery((q) => ({ ...q, text }));
      }, 220),
    [],
  );

  const onSearch = (v: string) => {
    setSearchInput(v);
    pushSearch(v);
  };

  // ---------- 快捷键 ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const editing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      const mod = e.ctrlKey || e.metaKey;

      // Ctrl+P 命令面板（Notion / VS Code 惯例；K 已被「添加凭证」占用）
      if (mod && e.key.toLowerCase() === 'p' && !e.shiftKey) {
        e.preventDefault();
        setDialog({ kind: 'palette' });
        return;
      }
      // Ctrl+, 打开设置（Obsidian / VS Code 惯例）
      if (mod && e.key === ',') {
        e.preventDefault();
        void api.openSettings();
        return;
      }
      // Ctrl+[ / Ctrl+] 导航历史后退 / 前进
      if (mod && (e.key === '[' || e.key === ']')) {
        e.preventDefault();
        setNavCursor((c) => {
          const next = e.key === '[' ? c - 1 : c + 1;
          if (next < 0 || next >= navHistory.length) return c;
          setCurrentId(navHistory[next]);
          navCursorRef.current = next;
          return next;
        });
        return;
      }
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setDialog({ kind: 'secret', resource: null });
        return;
      }
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        setDialog({ kind: 'saveFilter' });
        return;
      }
      if (mod && e.key.toLowerCase() === 'a' && !editing) {
        e.preventDefault();
        setSelected(new Set(items.map((r) => r.id)));
        return;
      }
      if (mod && e.key.toLowerCase() === 'b' && !editing) {
        // 切换订阅看板。快捷键切换也是用户主动的主区切换，加同样的过渡
        e.preventDefault();
        withViewTransition(mainView === 'board' ? 'list' : 'board', () =>
          setMainView((v) => (v === 'board' ? 'list' : 'board')),
        );
        return;
      }
      if (e.key === 'Delete' && selected.size && !editing) {
        e.preventDefault();
        setDialog({ kind: 'delete' });
        return;
      }
      if (e.key === 'Escape' && !editing) {
        setSelected(new Set());
        setMenu(null);
      }
      if (mod && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        (document.querySelector('.search-box input') as HTMLInputElement | null)?.focus();
      }
      if (mod && e.key === 'Enter' && currentId) {
        e.preventDefault();
        const r = items.find((x) => x.id === currentId);
        if (r) void openResource(r);
      }
      // 上下方向键移动选中行（键盘流操作）
      if (!editing && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault();
        const idx = items.findIndex((r) => r.id === currentId);
        const next = e.key === 'ArrowDown' ? Math.min(items.length - 1, idx + 1) : Math.max(0, idx - 1);
        const target = items[next === -1 ? 0 : next];
        if (target) {
          setCurrentId(target.id);
          document
            .querySelector(`.list-row.cur`)
            ?.scrollIntoView({ block: 'nearest' });
        }
      }
      if (e.key === 'Enter' && !editing && !selected.size && currentId) {
        e.preventDefault();
        const r = items.find((item) => item.id === currentId);
        if (r?.kind === 'secret') setDialog({ kind: 'secret', resource: r });
        else if (r) void openResource(r);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [items, selected, currentId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- 资源操作 ----------
  const createResourceOfKind = (kind: ResourceKind) => {
    if (kind === 'secret') setDialog({ kind: 'secret', resource: null });
    else setDialog({ kind: 'resource', resourceKind: kind });
  };

  const openResource = async (r: Resource) => {
    if (r.kind === 'secret') {
      setDialog({ kind: 'secret', resource: r });
      return;
    }
    if (r.url) await api.openExternal(r.url);
    else if (r.filePath) await api.openPath(r.filePath);
    else toast('该资源没有链接或文件路径', 'info');
  };

  const patch = async (id: string, p: Partial<Resource>) => {
    await api.updateResource(id, p);
  };

  /** 从 3D 资源轨道定位到列表中的真实记录，并同步导航历史。 */
  const pickOrbitResource = (resource: Resource) => {
    setCurrentId(resource.id);
    setMainView('list');
    setNavHistory((prev) => {
      const next = [...prev, resource.id];
      const trimmed = next.slice(0, navCursorRef.current + 1);
      navCursorRef.current = trimmed.length;
      return trimmed.slice(-50);
    });
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        document
          .querySelector('.list-row.cur')
          ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    });
  };

  const toggleSelect = (id: string, shift: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (shift && lastClickedId.current) {
        const idx = items.findIndex((r) => r.id === id);
        const from = items.findIndex((r) => r.id === lastClickedId.current);
        if (idx >= 0 && from >= 0) {
          const [a, b] = idx < from ? [idx, from] : [from, idx];
          for (let i = a; i <= b; i++) next.add(items[i].id);
        }
      } else if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      lastClickedId.current = id;
      return next;
    });
    // 记录进导航历史，供 Ctrl+[ / Ctrl+] 前进后退
    setCurrentId(id);
    setNavHistory((prev) => {
      const next = [...prev, id];
      // 截断「前进」分支，否则历史会分叉
      const trimmed = next.slice(0, navCursorRef.current + 1);
      navCursorRef.current = trimmed.length;
      return trimmed.slice(-50);
    });
  };

  const toggleAll = () => {
    setSelected((prev) =>
      prev.size === items.length ? new Set() : new Set(items.map((r) => r.id)),
    );
  };

  const targetIds = (): string[] => (selected.size ? [...selected] : currentId ? [currentId] : []);

  const doBatch = async (
    action: Parameters<typeof api.batchUpdate>[1],
    successMsg?: string,
  ) => {
    const ids = targetIds();
    if (!ids.length) {
      toast('请先选择资源', 'info');
      return;
    }
    const res = await api.batchUpdate(ids, action);
    toast(successMsg ?? `已处理 ${res.affected} 条记录`, 'success');
    setSelected(new Set());
  };

  const doDelete = async () => {
    const ids = targetIds();
    if (!ids.length) return;
    const res = await api.deleteResources(ids);
    toast(`已删除 ${res.affected} 条记录`, 'success');
    setSelected(new Set());
    setCurrentId(null);
    setDialog({ kind: 'none' });
  };

  /** 导出全部数据为 JSON（命令面板与右键菜单共用） */
  const doExportAll = async () => {
    const res = await api.exportAll();
    if (res.canceled) return;
    if (res.ok && res.path) toast(`已导出到 ${res.path}`, 'success');
    else toast('导出失败', 'error');
  };

  const doExport = async () => {
    const ids = selected.size ? [...selected] : items.map((r) => r.id);
    if (!ids.length) {
      toast('没有可导出的资源', 'info');
      return;
    }
    const res = await api.exportSelected(ids);
    if (res.ok && res.path) toast(`已导出到 ${res.path}`, 'success');
  };

  // ---------- 右键菜单 ----------
  const buildMenu = (): MenuEntry[] => {
    const ids = targetIds();
    const multi = ids.length > 1;
    const has = ids.length > 0;
    const cur = items.find((r) => r.id === (menu?.id ?? currentId));
    const anyFav = items.filter((r) => ids.includes(r.id)).every((r) => r.favorite);

    return [
      {
        label: has ? (multi ? `打开 ${ids.length} 条资源` : '打开') : '打开',
        icon: <FolderInput size={13} />,
        disabled: !has || (ids.length === 1 && !cur?.url && !cur?.filePath),
        onClick: () => {
          for (const id of ids) {
            const r = items.find((x) => x.id === id);
            if (r) void openResource(r);
          }
        },
      },
      {
        label: '复制链接 / 路径',
        icon: <Copy size={13} />,
        disabled: !has || (!cur?.url && !cur?.filePath),
        onClick: async () => {
          const text = ids
            .map((id) => items.find((r) => r.id === id))
            .filter(Boolean)
            .map((r) => r!.url || r!.filePath || '')
            .filter(Boolean)
            .join('\n');
          const ok = await copyText(text);
          toast(ok ? `已复制 ${ids.length} 条到剪贴板` : '复制失败', ok ? 'success' : 'error');
        },
      },
      { separator: true },
      {
        label: anyFav ? '取消收藏' : '加入收藏',
        icon: <Star size={13} />,
        disabled: !has,
        onClick: () => doBatch({ type: 'favorite', value: !anyFav }, `已${anyFav ? '取消收藏' : '收藏'} ${ids.length} 条`),
      },
      {
        label: '标签',
        icon: <Tag size={13} />,
        disabled: !has,
        children: [
          { label: '批量添加标签…', onClick: () => setDialog({ kind: 'tags', mode: 'add' }) },
          { label: '批量移除标签…', onClick: () => setDialog({ kind: 'tags', mode: 'remove' }) },
          { separator: true },
          ...(stats?.tags.slice(0, 12) || []).map((t) => ({
            label: t.name,
            onClick: () => doBatch({ type: 'addTags', tags: [t.name] }, `已为 ${ids.length} 条添加标签「${t.name}」`),
          })),
        ],
      },
      {
        label: '移动到分类',
        icon: <BookmarkPlus size={13} />,
        disabled: !has,
        children: [
          { label: '选择分类…', onClick: () => setDialog({ kind: 'category', mode: 'set' }) },
          ...(stats?.categories.slice(0, 10) || []).map((c) => ({
            label: c.name,
            onClick: () => doBatch({ type: 'setCategory', category: c.name }, `已移动 ${ids.length} 条到「${c.name}」`),
          })),
          { separator: true },
          { label: '清除分类', onClick: () => doBatch({ type: 'clearCategory' }, '已清除分类') },
        ],
      },
      { separator: true },
      { label: '导出选中为 CSV', icon: <FileDown size={13} />, disabled: !has, onClick: doExport },
      {
        label: '导出全部数据 (JSON)',
        icon: <Download size={13} />,
        onClick: doExportAll,
      },
      { separator: true },
      {
        label: multi ? `删除 ${ids.length} 条` : '删除',
        icon: <Trash2 size={13} />,
        danger: true,
        disabled: !has,
        shortcut: 'Del',
        onClick: () => setDialog({ kind: 'delete' }),
      },
    ];
  };

  const onRowContext = (e: React.MouseEvent, id: string) => {
    e.preventDefault();
    setCurrentId(id);
    if (!selected.has(id)) setSelected(new Set([id]));
    setMenu({ x: e.clientX, y: e.clientY, id });
  };

  // ---------- 排序 ----------
  const onSort = (field: NonNullable<FilterQuery['sortBy']>) => {
    setQuery((q) => ({
      ...q,
      sortBy: field,
      sortOrder: q.sortBy === field && q.sortOrder === 'desc' ? 'asc' : 'desc',
    }));
  };

  const applyFilter = (f: SavedFilter) => {
    const q = f.query;
    setSearchInput(f.query.text ?? '');
    setQuery({ ...emptyQuery(), ...f.query });
    setActiveCat(q.categories?.[0] ?? null);
    setActiveTags(q.tags ?? []);
    setActiveKind(q.kind ?? q.kinds?.[0] ?? null);
    setActiveQuick(
      q.favorite
        ? 'favorite'
        : q.expiringWithinDays !== undefined
          ? 'expiring'
          : q.balanceBelow !== undefined
            ? 'lowBalance'
            : null,
    );
    setSelected(new Set());
    setCurrentId(null);
    setMainView('list');
  };

  const current = items.find((r) => r.id === currentId) ?? null;
  const filterCount =
    (query.text ? 1 : 0) +
    (activeCat ? 1 : 0) +
    activeTags.length +
    (activeKind ? 1 : 0) +
    (activeQuick ? 1 : 0) +
    (query.from || query.to ? 1 : 0);

  const activeFilterLabel = (() => {
    const parts: string[] = [];
    if (activeCat) parts.push(`分类「${activeCat}」`);
    if (activeTags.length) parts.push(`标签「${activeTags.join('、')}」`);
    if (activeKind && activeQuick !== 'expiring' && activeQuick !== 'lowBalance') {
      parts.push(`类型「${kindLabel(activeKind)}」`);
    }
    if (activeQuick === 'favorite') parts.push('收藏');
    if (activeQuick === 'recent7') parts.push('最近 7 天');
    if (activeQuick === 'expiring') parts.push('即将到期');
    if (activeQuick === 'lowBalance') parts.push('余额不足');
    if (query.text) parts.push(`关键词「${query.text}」`);
    if (!parts.length) return null;
    return parts.length > 2 ? `${parts.slice(0, 2).join('、')} 等筛选` : parts.join('、');
  })();

  const clearAll = () => {
    setQuery(emptyQuery());
    setSearchInput('');
    setActiveCat(null);
    setActiveTags([]);
    setActiveQuick(null);
    setActiveKind(null);
  };

  if (!settings || !stats) {
    return <BootSkeleton ready={loaded} />;
  }

  return (
    <div className="app">
      <header className="titlebar">
        <div className="brand">
          <BrandMark />
        </div>
        <span className="muted" style={{ fontSize: 11 }}>
          {items.length} / {stats.total} 条
        </span>
        <div className="spacer" />
        <button
          className="btn sm"
          onClick={() => setDialog({ kind: 'secret', resource: null })}
          title="添加凭证或订阅 (Ctrl+K)"
        >
          <KeyRound size={13} /> 添加凭证
        </button>
        <button className="btn primary sm" onClick={() => api.quickAdd()} title="快速添加（全局快捷键）">
          <Plus size={13} /> 快速添加
        </button>
        <button className="btn ghost icon" title="设置" onClick={() => void api.openSettings()}>
          <SettingsIcon size={15} />
        </button>
        {/*
          这里曾经有一组自绘的最小化/最大化/关闭按钮。
          已改为由系统绘制（主进程 titleBarStyle:'hidden' + titleBarOverlay）：
          自绘按钮拿不到 Windows 11 的 Snap Layouts（悬停最大化弹出吸附布局），
          也拿不到原生贴边行为。系统按钮占用的宽度由 CSS 的 env(titlebar-area-*) 让出。
        */}
      </header>

      <div className="body">
        <Sidebar
          stats={stats}
          query={query}
          activeCat={activeCat}
          activeTags={activeTags}
          activeQuick={activeQuick}
          activeKind={activeKind}
          collapsed={Boolean(settings?.sidebarCollapsed)}
          onToggleCollapse={() =>
            setSettings((s) => (s ? { ...s, sidebarCollapsed: !s.sidebarCollapsed } : s))
          }
          onAddSecret={() => setDialog({ kind: 'secret', resource: null })}
          onNewResource={createResourceOfKind}
          onBatchAccount={() => setDialog({ kind: 'batchAccount' })}
          onPickCategory={(c) => {
            setActiveCat(c);
            setActiveTags([]);
            setActiveKind(null);
            setActiveQuick(null);
            setSelected(new Set());
            setCurrentId(null);
            setMainView('list');
          }}
          onPickKind={(k) => {
            setActiveKind(k);
            setActiveCat(null);
            setActiveTags([]);
            setActiveQuick(null);
            setSelected(new Set());
            setCurrentId(null);
            setMainView('list');
          }}
          onToggleTag={(t) => {
            setActiveTags((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
            setActiveCat(null);
            setActiveKind(null);
            setActiveQuick(null);
            setSelected(new Set());
            setCurrentId(null);
            setMainView('list');
          }}
          onQuickFilter={(k) => {
            setActiveQuick(k);
            setActiveKind(k === 'expiring' || k === 'lowBalance' ? 'secret' : null);
            setActiveCat(null);
            setActiveTags([]);
            setSelected(new Set());
            setCurrentId(null);
            setMainView('list');
          }}
          onRenameCategory={async (from, to) => {
            const r = await api.renameCategory(from, to);
            if (activeCat === from) setActiveCat(to);
            toast(`已重命名分类，影响 ${r.affected} 条记录`, 'success');
          }}
          onDeleteCategory={async (name) => {
            if (!window.confirm(`确定删除分类「${name}」？分类下的资源不会被删除。`)) return;
            const r = await api.deleteCategory(name);
            if (activeCat === name) setActiveCat(null);
            toast(`已删除分类，${r.affected} 条资源转为未分类`, 'success');
          }}
          onRenameTag={async (from, to) => {
            const r = await api.renameTag(from, to);
            setActiveTags((prev) => prev.map((t) => (t === from ? to : t)));
            toast(`已重命名标签，影响 ${r.affected} 条记录`, 'success');
          }}
          onDeleteTag={async (name) => {
            if (!window.confirm(`确定删除标签「${name}」？`)) return;
            const r = await api.deleteTag(name);
            setActiveTags((prev) => prev.filter((t) => t !== name));
            toast(`已删除标签，影响 ${r.affected} 条记录`, 'success');
          }}
        />

        <main className="main">
          <div className="toolbar">
            {/* 视图切换 */}
            <div className="view-switch" role="tablist" aria-label="视图切换">
              <button
                className={`vs-btn${mainView === 'list' ? ' on' : ''}`}
                onClick={() => withViewTransition('list', () => setMainView('list'))}
                title="列表视图"
                role="tab"
                aria-selected={mainView === 'list'}
              >
                <List size={13} /> 列表
              </button>
              <button
                className={`vs-btn${mainView === 'board' ? ' on' : ''}`}
                onClick={() => withViewTransition('board', () => setMainView('board'))}
                title="订阅看板 (Ctrl+B)"
                role="tab"
                aria-selected={mainView === 'board'}
              >
                <LayoutDashboard size={13} /> 看板
                {dashboard && dashboard.expired.length + dashboard.critical.length > 0 && (
                  <span className="vs-dot" />
                )}
              </button>
            </div>

            <div className="search-box">
              <span className="sicon">
                <Search size={14} />
              </span>
              <input
                className="input"
                placeholder="全文搜索标题、描述、备注、标签…"
                value={searchInput}
                onChange={(e) => onSearch(e.target.value)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Escape') {
                    setSearchInput('');
                    setQuery((q) => ({ ...q, text: '' }));
                  }
                }}
              />
              {searchInput && (
                <span className="sclear">
                  <button
                    className="btn ghost icon sm"
                    title="清除搜索"
                    onClick={() => {
                      setSearchInput('');
                      setQuery((q) => ({ ...q, text: '' }));
                    }}
                  >
                    <X size={12} />
                  </button>
                </span>
              )}
            </div>

            <select
              className="select"
              style={{ width: 118 }}
              value={query.tagMode}
              title="多标签匹配方式"
              onChange={(e) =>
                setQuery((q) => ({ ...q, tagMode: e.target.value as 'any' | 'all' }))
              }
            >
              <option value="any">标签：任一命中</option>
              <option value="all">标签：全部命中</option>
            </select>

            <button
              className="btn"
              onClick={() => setDialog({ kind: 'dateRange' })}
              title="按时间范围筛选"
            >
              <Pin size={13} /> 时间范围
            </button>

            <button
              className="btn"
              onClick={() => setDialog({ kind: 'saveFilter' })}
              title="保存当前筛选条件 (Ctrl+S)"
            >
              <Save size={13} /> 保存筛选
            </button>

            <button className="btn" onClick={() => setDialog({ kind: 'import' })} title="批量导入 CSV / JSON">
              <FileUp size={13} /> 导入
            </button>

            <button className="btn" onClick={doExport} title="导出选中项为 CSV">
              <FileDown size={13} /> 导出
            </button>

            <button
              className="btn"
              title="立即创建一份备份"
              onClick={async () => {
                const r = await api.backupNow();
                if (r.path) toast('备份完成', 'success');
              }}
            >
              <DownloadCloud size={13} /> 备份
            </button>

            <div className="spacer" />

            <select
              className="select"
              style={{ width: 128 }}
              value="saved"
              onChange={(e) => {
                const f = filters.find((x) => x.id === e.target.value);
                if (f) applyFilter(f);
                e.target.value = 'saved';
              }}
              title="应用已保存的筛选条件"
            >
              <option value="saved">已保存的筛选…</option>
              {filters.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>

          {filterCount > 0 && (
            <div className="filter-bar">
              <span className="muted">当前筛选：</span>
              {query.text && (
                <span className="chip">
                  关键词 <b>{query.text}</b>
                  <button onClick={() => { setSearchInput(''); setQuery((q) => ({ ...q, text: '' })); }}>
                    <X size={11} />
                  </button>
                </span>
              )}
              {activeCat && (
                <span className="chip">
                  分类 <b>{activeCat}</b>
                  <button onClick={() => setActiveCat(null)}>
                    <X size={11} />
                  </button>
                </span>
              )}
              {activeTags.map((t) => (
                <span className="chip" key={t}>
                  标签 <b>{t}</b>
                  <button onClick={() => setActiveTags((p) => p.filter((x) => x !== t))}>
                    <X size={11} />
                  </button>
                </span>
              ))}
              {activeKind && (
                <span className="chip">
                  类型 <b>{kindLabel(activeKind)}</b>
                  <button onClick={() => setActiveKind(null)}>
                    <X size={11} />
                  </button>
                </span>
              )}
              {activeQuick === 'favorite' && (
                <span className="chip">
                  仅看 <b>收藏</b>
                  <button onClick={() => setActiveQuick(null)}>
                    <X size={11} />
                  </button>
                </span>
              )}
              {activeQuick === 'recent7' && (
                <span className="chip">
                  <b>最近 7 天新增</b>
                  <button onClick={() => setActiveQuick(null)}>
                    <X size={11} />
                  </button>
                </span>
              )}
              {(query.from || query.to) && (
                <span className="chip">
                  {query.from ? new Date(query.from).toLocaleDateString('zh-CN') : '不限'} ~{' '}
                  {query.to ? new Date(query.to).toLocaleDateString('zh-CN') : '不限'}
                  <button
                    onClick={() =>
                      setQuery((q) => ({ ...q, from: undefined, to: undefined }))
                    }
                  >
                    <X size={11} />
                  </button>
                </span>
              )}
              <button className="btn ghost sm" onClick={clearAll}>
                <PinOff size={12} /> 清除全部
              </button>
            </div>
          )}

          {selected.size > 0 && (
            <div className="bulk-bar">
              <span>已选中 {selected.size} 项</span>
              <button
                className="btn sm"
                onClick={() => doBatch({ type: 'favorite', value: true }, '已批量收藏')}
              >
                <Star size={12} /> 收藏
              </button>
              <button
                className="btn sm"
                onClick={() => doBatch({ type: 'favorite', value: false }, '已取消收藏')}
              >
                <PinOff size={12} /> 取消收藏
              </button>
              <button className="btn sm" onClick={() => setDialog({ kind: 'tags', mode: 'add' })}>
                <Tag size={12} /> 添加标签
              </button>
              <button className="btn sm" onClick={() => setDialog({ kind: 'category', mode: 'set' })}>
                <BookmarkPlus size={12} /> 移动分类
              </button>
              <button className="btn sm" onClick={doExport}>
                <Upload size={12} /> 导出
              </button>
              <button className="btn sm danger" onClick={() => setDialog({ kind: 'delete' })}>
                <Trash2 size={12} /> 删除
              </button>
              <div className="spacer" />
              <button className="btn ghost sm" onClick={() => setSelected(new Set())}>
                取消选择
              </button>
            </div>
          )}

          {mainView === 'board' && dashboard ? (
            <div className="list-wrap board-wrap">
              <SubscriptionBoard
                data={dashboard}
                resources={items}
                onPick={(id) => {
                  setCurrentId(id);
                  setMainView('list');
                  setActiveKind('secret');
                }}
                onAdd={() => setDialog({ kind: 'secret', resource: null })}
              />
            </div>
          ) : (
            <div ref={listRef} className="list-stage">
              <ResourceList
                items={items}
                selected={selected}
                currentId={currentId}
                sortBy={query.sortBy ?? 'updatedAt'}
                sortOrder={query.sortOrder ?? 'desc'}
                onSort={onSort}
                onToggleSelect={toggleSelect}
                onToggleAll={toggleAll}
                onActivate={(id) => {
                  const r = items.find((x) => x.id === id);
                  if (r) void openResource(r);
                }}
                onContextMenu={onRowContext}
                onOpen={(r) => void openResource(r)}
                createKind={activeKind}
                onCreate={createResourceOfKind}
              />
            </div>
          )}

          <div className="statusbar">
            <span>共 {items.length} 条</span>
            {selected.size > 0 && <span>已选 {selected.size}</span>}
            {mainView === 'list' ? (
              <span>
                排序：{sortLabel(query.sortBy ?? 'updatedAt')} ·{' '}
                {(query.sortOrder ?? 'desc') === 'desc' ? '降序' : '升序'}
              </span>
            ) : (
              <span>
                凭证 {dashboard?.total ?? 0} 条 · 已填密钥 {dashboard?.withSecret ?? 0} 条
              </span>
            )}
            <div className="spacer" />
            {navHistory.length > 1 && (
              <span className="muted" title="Ctrl+[ / Ctrl+] 可在访问过的资源间前进后退">
                {navCursor + 1}/{navHistory.length}
              </span>
            )}
            <span className="muted">
              <b style={{ color: 'var(--text-soft)' }}>Ctrl+P</b> 命令面板 ·{' '}
              <b style={{ color: 'var(--text-soft)' }}>Ctrl+K</b> 添加凭证 ·{' '}
              <b style={{ color: 'var(--text-soft)' }}>Ctrl+B</b> 看板 ·{' '}
              <b style={{ color: 'var(--text-soft)' }}>Ctrl+,</b> 设置
            </span>
          </div>
        </main>

        <DetailPanel
          resource={current}
          resources={items}
          settings={settings}
          allCategories={stats.categories.map((c) => c.name)}
          stats={stats}
          filterLabel={activeFilterLabel}
          resultCount={items.length}
          onPickResource={pickOrbitResource}
          onPatch={patch}
          onOpen={(r) => void openResource(r)}
          onEditSecret={(r) => setDialog({ kind: 'secret', resource: r })}
          onCreate={createResourceOfKind}
          onQuickAdd={() => void api.quickAdd()}
          onClearFilters={clearAll}
          onClose={() => setCurrentId(null)}
        />
      </div>

      {menu && <ContextMenu x={menu.x} y={menu.y} items={buildMenu()} onClose={() => setMenu(null)} />}

      {dialog.kind === 'secret' && (
        <SecretEditor
          resource={dialog.resource}
          presets={presets}
          initialSecret={pendingSecret}
          onClose={() => {
            setPendingSecret(null);
            setDialog({ kind: 'none' });
          }}
          onSaved={(saved) => {
            setPendingSecret(null);
            setCurrentId(saved.id);
            void reload();
            if (activeKind !== 'secret' && activeQuick !== 'expiring') {
              setActiveKind('secret');
            }
          }}
        />
      )}

      {dialog.kind === 'resource' && (
        <ResourceEditor
          initialKind={dialog.resourceKind}
          category={activeCat}
          allCategories={stats.categories.map((category) => category.name)}
          onClose={() => setDialog({ kind: 'none' })}
          onSaved={(saved) => {
            void reload();
            setActiveKind(saved.kind);
            setActiveCat(null);
            setActiveTags([]);
            setActiveQuick(null);
            setSelected(new Set([saved.id]));
            setCurrentId(saved.id);
            setMainView('list');
          }}
        />
      )}

      {/* 密钥生成器：可独立打开，也可由凭证编辑页唤起并回填 */}
      {dialog.kind === 'generator' && (
        <GeneratorDialog
          open
          keyPrefix={dialog.prefix}
          onClose={() => setDialog({ kind: 'none' })}
          onUse={(v) => {
            setPendingSecret(v);
            setDialog({ kind: 'secret', resource: null });
            toast('已生成并填入密钥，记得保存', 'success');
          }}
        />
      )}

      {/* 批量录入账号 */}
      {dialog.kind === 'batchAccount' && (
        <BatchAccountDialog
          open
          onClose={() => setDialog({ kind: 'none' })}
          onImported={() => {
            void reload();
            setActiveKind('secret');
            setMainView('list');
          }}
        />
      )}

      {/* 命令面板 */}
      <CommandPalette
        open={dialog.kind === 'palette'}
        stats={stats}
        items={items}
        currentId={currentId}
        onClose={() => setDialog({ kind: 'none' })}
        onNavigate={(id) => {
          setCurrentId(id);
          setMainView('list');
        }}
        onSetView={(v) => setMainView(v)}
        onSetKind={(k) => {
          setActiveKind(k);
          setActiveCat(null);
          setActiveTags([]);
          setActiveQuick(null);
          setSelected(new Set());
          setCurrentId(null);
          setMainView('list');
        }}
        onQuickFilter={(k) => {
          setActiveQuick(k);
          setActiveKind(k === 'expiring' || k === 'lowBalance' ? 'secret' : null);
          setActiveCat(null);
          setActiveTags([]);
          setSelected(new Set());
          setCurrentId(null);
          setMainView('list');
        }}
        onPickCategory={(c) => {
          setActiveCat(c);
          setActiveKind(null);
          setActiveTags([]);
          setActiveQuick(null);
          setSelected(new Set());
          setCurrentId(null);
          setMainView('list');
        }}
        onSaveFilter={() => setDialog({ kind: 'saveFilter' })}
        onBatchAccount={() => setDialog({ kind: 'batchAccount' })}
        onAddSecret={() => setDialog({ kind: 'secret', resource: null })}
        onOpenGenerator={() => setDialog({ kind: 'generator' })}
        onOpenSettings={() => void api.openSettings()}
        onExport={() => void doExportAll()}
        onImport={() => setDialog({ kind: 'import' })}
        onBackup={async () => {
          const r = await api.backupNow();
          toast(r.ok ? `已创建备份：${r.path}` : '备份失败', r.ok ? 'success' : 'error');
        }}
      />

      <Dialogs
        dialog={dialog}
        setDialog={setDialog}
        query={query}
        filter={buildFilter()}
        setQuery={setQuery}
        activeTags={activeTags}
        stats={stats}
        items={items}
        selected={selected}
        filters={filters}
        onApplyFilter={applyFilter}
        onDeleteFilter={async (id) => {
          await api.deleteFilter(id);
          toast('已删除筛选条件', 'success');
        }}
        onDelete={doDelete}
        toast={toast}
      />
    </div>
  );
}

function sortLabel(f: NonNullable<FilterQuery['sortBy']>): string {
  return {
    title: '标题',
    category: '分类',
    createdAt: '创建时间',
    updatedAt: '更新时间',
    expiresAt: '到期时间',
    balance: '余额',
  }[f];
}

function kindLabel(kind: NonNullable<KindKey>): string {
  return { link: '网页链接', file: '本地文件', note: '笔记备忘', secret: '凭证订阅' }[kind];
}

/** 各类弹窗容器 */
function Dialogs(props: {
  dialog: Dialog;
  setDialog: (d: Dialog) => void;
  query: Query;
  filter: FilterQuery;
  setQuery: React.Dispatch<React.SetStateAction<Query>>;
  activeTags: string[];
  stats: { categories: { name: string; count: number }[]; tags: { name: string; count: number }[] };
  items: Resource[];
  selected: Set<string>;
  filters: SavedFilter[];
  onApplyFilter: (f: SavedFilter) => void;
  onDeleteFilter: (id: string) => Promise<void>;
  onDelete: () => Promise<void>;
  toast: (m: string, k?: 'info' | 'error' | 'success') => void;
}) {
  const { dialog } = props;

  if (dialog.kind === 'saveFilter') {
    return <SaveFilterDialog {...props} />;
  }
  if (dialog.kind === 'tags') {
    return <TagsDialog {...props} />;
  }
  if (dialog.kind === 'category') {
    return <CategoryDialog {...props} />;
  }
  if (dialog.kind === 'delete') {
    return <DeleteDialog {...props} />;
  }
  if (dialog.kind === 'import') {
    return <ImportDialog {...props} />;
  }
  if (dialog.kind === 'dateRange') {
    return <DateRangeDialog {...props} />;
  }
  return null;
}

function SaveFilterDialog(props: {
  dialog: Dialog;
  setDialog: (d: Dialog) => void;
  query: Query;
  filter: FilterQuery;
  toast: (m: string, k?: 'info' | 'error' | 'success') => void;
}) {
  const [name, setName] = useState('');
  const f = props.filter;
  const desc: string[] = [];
  if (f.text) desc.push(`关键词「${f.text}」`);
  if (f.categories?.length) desc.push(`分类：${f.categories.join('、')}`);
  if (f.tags?.length) desc.push(`标签（${f.tagMode === 'all' ? '全部' : '任一'}）：${f.tags.join('、')}`);
  if (f.kind) desc.push(`类型：${f.kind}`);
  if (f.from || f.to) desc.push('限定时间范围');

  return (
    <Modal
      title="保存当前筛选条件"
      onClose={() => props.setDialog({ kind: 'none' })}
      footer={
        <>
          <button className="btn" onClick={() => props.setDialog({ kind: 'none' })}>
            取消
          </button>
          <button
            className="btn primary"
            disabled={!name.trim()}
            onClick={async () => {
              await api.saveFilter(
                name.trim(),
                f,
              );
              props.toast(`已保存筛选条件「${name.trim()}」`, 'success');
              props.setDialog({ kind: 'none' });
            }}
          >
            保存
          </button>
        </>
      }
    >
      <label className="field">
        <span className="lbl">筛选条件名称</span>
        <input
          className="input"
          autoFocus
          placeholder="例如：待读技术文章"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter' && name.trim()) (e.target as HTMLInputElement).blur();
          }}
        />
      </label>
      <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>
        将保存：
        {desc.length ? (
          <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
            {desc.map((d, i) => (
              <li key={i}>{d}</li>
            ))}
          </ul>
        ) : (
          <span className="muted">（无筛选条件，将保存为「查看全部」）</span>
        )}
      </div>
    </Modal>
  );
}

function TagsDialog(props: {
  dialog: { kind: 'tags'; mode: 'add' | 'remove' } | Dialog;
  setDialog: (d: Dialog) => void;
  stats: { tags: { name: string; count: number }[] };
  selected: Set<string>;
  items: Resource[];
  toast: (m: string, k?: 'info' | 'error' | 'success') => void;
}) {
  const [text, setText] = useState('');
  const isAdd = props.dialog.kind === 'tags' && props.dialog.mode === 'add';
  const count = props.selected.size || 1;

  const submit = async () => {
    const names = text
      .split(/[,;，；\s]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    if (!names.length) return;
    const ids = props.selected.size ? [...props.selected] : [];
    if (!ids.length) {
      props.toast('请先在列表中选择要操作的资源', 'info');
      return;
    }
    const res = await api.batchUpdate(
      ids,
      isAdd ? { type: 'addTags', tags: names } : { type: 'removeTags', tags: names },
    );
    props.toast(`${isAdd ? '已添加' : '已移除'}标签，处理 ${res.affected} 条`, 'success');
    props.setDialog({ kind: 'none' });
  };

  return (
    <Modal
      title={`${isAdd ? '添加' : '移除'}标签${count > 1 ? `（${count} 条资源）` : ''}`}
      onClose={() => props.setDialog({ kind: 'none' })}
      footer={
        <>
          <button className="btn" onClick={() => props.setDialog({ kind: 'none' })}>
            取消
          </button>
          <button className="btn primary" disabled={!text.trim()} onClick={submit}>
            确定
          </button>
        </>
      }
    >
      <label className="field">
        <span className="lbl">标签名称（多个用逗号或空格分隔）</span>
        <input
          className="input"
          autoFocus
          placeholder="例如：待读, 深度学习"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') submit();
          }}
        />
      </label>
      {props.stats.tags.length > 0 && (
        <>
          <div style={{ fontSize: 12, color: 'var(--text-soft)', marginBottom: 6 }}>
            {isAdd ? '点击快速添加' : '点击快速移除'}
          </div>
          <div className="tag-cloud">
            {props.stats.tags.map((t) => (
              <span
                key={t.name}
                className="tag-chip"
                style={{ cursor: 'pointer' }}
                onClick={() => setText((prev) => (prev ? `${prev} ${t.name}` : t.name))}
              >
                {t.name}
                <span className="badge-count">{t.count}</span>
              </span>
            ))}
          </div>
        </>
      )}
    </Modal>
  );
}

function CategoryDialog(props: {
  dialog: Dialog;
  setDialog: (d: Dialog) => void;
  stats: { categories: { name: string; count: number }[] };
  selected: Set<string>;
  toast: (m: string, k?: 'info' | 'error' | 'success') => void;
}) {
  const [name, setName] = useState('');
  const count = props.selected.size;

  const submit = async () => {
    const v = name.trim();
    if (!v || !count) return;
    const res = await api.batchUpdate([...props.selected], { type: 'setCategory', category: v });
    props.toast(`已将 ${res.affected} 条资源移动到「${v}」`, 'success');
    props.setDialog({ kind: 'none' });
  };

  return (
    <Modal
      title={`移动到分类${count ? `（${count} 条资源）` : ''}`}
      onClose={() => props.setDialog({ kind: 'none' })}
      footer={
        <>
          <button className="btn" onClick={() => props.setDialog({ kind: 'none' })}>
            取消
          </button>
          <button className="btn primary" disabled={!name.trim() || !count} onClick={submit}>
            移动
          </button>
        </>
      }
    >
      {!count && <div className="muted" style={{ marginBottom: 10 }}>请先在列表中选择资源</div>}
      <label className="field">
        <span className="lbl">目标分类</span>
        <input
          className="input"
          autoFocus
          list="cat-list-dlg"
          placeholder="输入或选择分类名"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') submit();
          }}
        />
        <datalist id="cat-list-dlg">
          {props.stats.categories.map((c) => (
            <option key={c.name} value={c.name}>
              {c.count} 条
            </option>
          ))}
        </datalist>
      </label>
      <div className="tag-cloud">
        {props.stats.categories.map((c) => (
          <span
            key={c.name}
            className="tag-chip"
            style={{ cursor: 'pointer' }}
            onClick={() => setName(c.name)}
          >
            {c.name}
            <span className="badge-count">{c.count}</span>
          </span>
        ))}
      </div>
    </Modal>
  );
}

function DeleteDialog(props: {
  dialog: Dialog;
  setDialog: (d: Dialog) => void;
  selected: Set<string>;
  items: Resource[];
  onDelete: () => Promise<void>;
}) {
  const ids = props.selected.size ? [...props.selected] : [];
  const targets = props.items.filter((r) => ids.includes(r.id));

  return (
    <Modal
      title="确认删除"
      onClose={() => props.setDialog({ kind: 'none' })}
      footer={
        <>
          <button className="btn" onClick={() => props.setDialog({ kind: 'none' })}>
            取消
          </button>
          <button className="btn danger" onClick={() => props.onDelete()}>
            <Trash2 size={13} /> 确认删除 {targets.length} 条
          </button>
        </>
      }
    >
      <p style={{ marginTop: 0 }}>
        即将删除 <b>{targets.length}</b> 条资源，此操作不可撤销（但可通过备份恢复）。
      </p>
      <div style={{ maxHeight: 220, overflowY: 'auto', fontSize: 12, color: 'var(--text-soft)' }}>
        {targets.slice(0, 50).map((r) => (
          <div key={r.id} style={{ padding: '2px 0' }}>
            · {r.title}
          </div>
        ))}
        {targets.length > 50 && <div className="muted">… 其余 {targets.length - 50} 条</div>}
      </div>
    </Modal>
  );
}

function DateRangeDialog(props: {
  dialog: Dialog;
  setDialog: (d: Dialog) => void;
  query: Query;
  setQuery: React.Dispatch<React.SetStateAction<Query>>;
}) {
  const toLocalInput = (ts?: number) =>
    ts ? new Date(ts - new Date(ts).getTimezoneOffset() * 60000).toISOString().slice(0, 10) : '';
  const [from, setFrom] = useState(toLocalInput(props.query.from));
  const [to, setTo] = useState(toLocalInput(props.query.to));
  const [field, setField] = useState(props.query.dateField);

  const quick = (days: number, label: string) => (
    <button
      className="btn sm"
      key={days}
      onClick={() => {
        const now = new Date();
        now.setHours(23, 59, 59, 999);
        const start = new Date();
        start.setDate(start.getDate() - days);
        start.setHours(0, 0, 0, 0);
        props.setQuery((q) => ({
          ...q,
          from: start.getTime(),
          to: now.getTime(),
          dateField: field,
        }));
        props.setDialog({ kind: 'none' });
      }}
    >
      {label}
    </button>
  );

  return (
    <Modal
      title="按时间范围筛选"
      onClose={() => props.setDialog({ kind: 'none' })}
      footer={
        <>
          <button
            className="btn"
            onClick={() => {
              props.setQuery((q) => ({ ...q, from: undefined, to: undefined }));
              props.setDialog({ kind: 'none' });
            }}
          >
            清除范围
          </button>
          <button className="btn" onClick={() => props.setDialog({ kind: 'none' })}>
            取消
          </button>
          <button
            className="btn primary"
            onClick={() => {
              props.setQuery((q) => ({
                ...q,
                from: from ? new Date(`${from}T00:00:00`).getTime() : undefined,
                to: to ? new Date(`${to}T23:59:59`).getTime() : undefined,
                dateField: field,
              }));
              props.setDialog({ kind: 'none' });
            }}
          >
            应用
          </button>
        </>
      }
    >
      <label className="field">
        <span className="lbl">时间依据</span>
        <select
          className="select"
          value={field}
          onChange={(e) => setField(e.target.value as 'createdAt' | 'updatedAt')}
        >
          <option value="createdAt">创建时间</option>
          <option value="updatedAt">更新时间</option>
        </select>
      </label>
      <div className="grid2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <label className="field">
          <span className="lbl">起始日期</span>
          <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="field">
          <span className="lbl">结束日期</span>
          <input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>
      <div className="divider" />
      <div style={{ fontSize: 12, color: 'var(--text-soft)', marginBottom: 7 }}>快捷区间</div>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        {quick(7, '最近 7 天')}
        {quick(30, '最近 30 天')}
        {quick(90, '最近 90 天')}
        {quick(365, '最近一年')}
      </div>
    </Modal>
  );
}

function ImportDialog(props: {
  dialog: Dialog;
  setDialog: (d: Dialog) => void;
  toast: (m: string, k?: 'info' | 'error' | 'success') => void;
}) {
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof api.pickAndPreviewImport>>>(null);
  const [dedupe, setDedupe] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void api.pickAndPreviewImport().then(setPreview);
  }, []);

  const doImport = async () => {
    if (!preview) return;
    setBusy(true);
    const res = await api.commitImport(preview, dedupe);
    setBusy(false);
    props.toast(
      `导入完成：新增 ${res.inserted} 条，更新 ${res.updated} 条` +
        (res.errors.length ? `，${res.errors.length} 行有警告` : ''),
      res.errors.length ? 'info' : 'success',
    );
    props.setDialog({ kind: 'none' });
  };

  return (
    <Modal
      title="批量导入资源"
      wide
      onClose={() => props.setDialog({ kind: 'none' })}
      footer={
        <>
          <button className="btn" onClick={() => props.setDialog({ kind: 'none' })}>
            取消
          </button>
          <button className="btn primary" disabled={!preview || busy || !preview.total} onClick={doImport}>
            {busy ? '导入中…' : `确认导入 ${preview?.total ?? 0} 条`}
          </button>
        </>
      }
    >
      {!preview && (
        <div className="empty" style={{ height: 160 }}>
          <div>请在弹出的文件选择框中选择 CSV 或 JSON 文件…</div>
        </div>
      )}
      {preview && (
        <>
          <div className="row" style={{ marginBottom: 8 }}>
            <span>
              文件格式：<b>{preview.format.toUpperCase()}</b>
            </span>
            <span>
              记录数：<b>{preview.total}</b>
            </span>
            <span>
              字段数：<b>{preview.columns.length}</b>
            </span>
          </div>
          <label className="checkbox" style={{ marginBottom: 10 }}>
            <input type="checkbox" checked={dedupe} onChange={(e) => setDedupe(e.target.checked)} />
            链接/路径已存在时更新原记录（不勾选则全部新增）
          </label>

          <div style={{ fontSize: 12, color: 'var(--text-soft)', marginBottom: 4 }}>
            支持的列名（中文或英文均可）：
            <span className="muted">
              标题、链接、分类、标签、描述、备注、收藏、创建时间、更新时间，也可使用
              <code> custom.xxx </code>形式指定自定义字段
            </span>
          </div>
          <div className="table-scroll">
            <table className="preview-table">
              <thead>
                <tr>
                  {preview.columns.map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.sample.map((row, i) => (
                  <tr key={i}>
                    {preview.columns.map((c) => (
                      <td key={c} title={row[c]}>
                        {row[c]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {preview.errors.length > 0 && (
            <div style={{ marginTop: 10, fontSize: 11, color: 'var(--warn)' }}>
              {preview.errors.slice(0, 5).map((e, i) => (
                <div key={i}>{e}</div>
              ))}
            </div>
          )}
          <div className="muted" style={{ fontSize: 11, marginTop: 8 }}>
            仅显示前 {preview.sample.length} 行作为预览，实际将导入全部 {preview.total} 行。
          </div>
        </>
      )}
    </Modal>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <Main />
    </ToastProvider>
  );
}

/** 供别处复用的格式化 */
export { fmtDateTime };
