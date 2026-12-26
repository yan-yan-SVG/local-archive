import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

export interface MenuEntry {
  label?: string;
  icon?: ReactNode;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  separator?: boolean;
  onClick?: () => void;
  children?: MenuEntry[];
}

interface Props {
  x: number;
  y: number;
  items: MenuEntry[];
  onClose: () => void;
}

/** 原生样式右键菜单（自绘，支持二级菜单与快捷键提示） */
export function ContextMenu({ x, y, items, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });
  const [sub, setSub] = useState<{ entry: MenuEntry; x: number; y: number } | null>(null);
  /** 键盘光标：顶级菜单与子菜单各一个下标（-1 = 尚未选中） */
  const [active, setActive] = useState(-1);
  const [subActive, setSubActive] = useState(-1);
  /** 连打字母做首字母跳转，700ms 内算同一次输入 */
  const typed = useRef({ buf: '', at: 0 });

  /** 打开菜单前焦点所在的元素，关闭后要还回去（WCAG 2.4.3 焦点顺序） */
  const restoreRef = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    restoreRef.current = document.activeElement as HTMLElement | null;
    // 焦点移进菜单：右键菜单必须能直接按 ↑↓ / Enter 操作，
    // 焦点留在背后的列表行上时，方向键会去移动列表而不是菜单
    ref.current?.focus();
    return () => restoreRef.current?.focus?.();
  }, []);

  /** 从 from 出发按 dir 找下一个可选项，到头折返（与 WAI-ARIA 菜单一致） */
  const step = (list: MenuEntry[], from: number, dir: 1 | -1): number => {
    const n = list.length;
    for (let k = 1; k <= n; k++) {
      const i = (from + dir * k + n * 2) % n;
      const it = list[i];
      if (it && !it.separator && !it.disabled) return i;
    }
    return from;
  };

  /** 展开子菜单。鼠标走 el 的矩形定位，键盘则沿父项左对齐往外推 */
  const openSub = (entry: MenuEntry, el?: HTMLElement | null) => {
    if (!entry.children?.length) return;
    const r = el?.getBoundingClientRect();
    setSub({ entry, x: r ? r.right - 2 : pos.x + 180, y: r ? r.top - 4 : pos.y });
    setSubActive(step(entry.children, -1, 1));
  };

  const itemEl = (idx: number) =>
    ref.current?.querySelector<HTMLElement>(`[data-ctx-idx="${idx}"]`) ?? null;

  /**
   * 菜单键盘导航。光标用 aria-activedescendant 表达（焦点始终留在菜单容器上），
   * 这样 Tab 不会在菜单项之间乱跳，读屏也能播报当前项。
   */
  const onMenuKey = (e: React.KeyboardEvent) => {
    const subItems = sub?.entry.children ?? [];
    const list = sub ? subItems : items;
    const cur = sub ? subActive : active;
    const setCur = sub ? setSubActive : setActive;

    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setCur(step(list, cur, e.key === 'ArrowDown' ? 1 : -1));
      return;
    }
    if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      setCur(step(list, e.key === 'Home' ? -1 : 0, e.key === 'Home' ? 1 : -1));
      return;
    }
    if (e.key === 'ArrowRight') {
      if (sub) return;
      const it = items[active];
      if (it?.children?.length && !it.disabled) {
        e.preventDefault();
        openSub(it, itemEl(active));
      }
      return;
    }
    if (e.key === 'ArrowLeft' && sub) {
      e.preventDefault();
      setSub(null);
      setSubActive(-1);
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (sub) {
        const c = subItems[subActive];
        if (c) {
          onClose();
          c.onClick?.();
        }
        return;
      }
      const it = items[active];
      if (!it || it.disabled) return;
      if (it.children?.length) openSub(it, itemEl(active));
      else {
        onClose();
        it.onClick?.();
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      // 第一下 Esc 只收子菜单，第二下才关掉整个菜单
      if (sub) {
        setSub(null);
        setSubActive(-1);
      } else onClose();
      return;
    }
    // 首字母跳转：子菜单项多时（比如分类/标签）比一路按方向键快
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const now = Date.now();
      typed.current.buf =
        now - typed.current.at < 700
          ? typed.current.buf + e.key.toLowerCase()
          : e.key.toLowerCase();
      typed.current.at = now;
      const hit = list.findIndex(
        (it) =>
          !it.separator &&
          !it.disabled &&
          (it.label ?? '').toLowerCase().startsWith(typed.current.buf),
      );
      if (hit >= 0) setCur(hit);
    }
  };

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({
      x: Math.min(x, window.innerWidth - r.width - 6),
      y: Math.min(y, window.innerHeight - r.height - 6),
    });
  }, [x, y, items]);

  useEffect(() => {
    const close = () => onClose();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // 焦点在菜单里时（键盘操作）交给容器上的处理器：它需要区分
      // 「关子菜单」和「关整个菜单」两件事，这里只管焦点在别处的兜底情况
      if (ref.current?.contains(document.activeElement)) return;
      onClose();
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('blur', close);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [onClose]);

  return (
    <>
      <div
        className="ctx"
        ref={ref}
        role="menu"
        tabIndex={-1}
        aria-label="操作菜单"
        aria-activedescendant={active >= 0 ? `ctx-i-${active}` : undefined}
        onKeyDown={onMenuKey}
        style={{ left: pos.x, top: pos.y }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {items.map((it, i) => {
          if (it.separator) return <div key={i} className="ctx-sep" />;
          const hasSub = !!it.children?.length;
          return (
            <div key={i}>
              <div
                id={`ctx-i-${i}`}
                data-ctx-idx={i}
                role="menuitem"
                aria-disabled={it.disabled || undefined}
                aria-haspopup={hasSub || undefined}
                aria-expanded={hasSub ? sub?.entry === it : undefined}
                className={`ctx-item${it.danger ? ' danger' : ''}${it.disabled ? ' disabled' : ''}${
                  i === active && !sub ? ' active' : ''
                }`}
                onClick={(e) => {
                  if (it.disabled) return;
                  e.stopPropagation();
                  if (hasSub) {
                    openSub(it, e.currentTarget as HTMLElement);
                    return;
                  }
                  onClose();
                  it.onClick?.();
                }}
                onMouseEnter={(e) => {
                  setActive(i);
                  if (hasSub && !it.disabled) {
                    openSub(it, e.currentTarget as HTMLElement);
                  } else {
                    setSub(null);
                    setSubActive(-1);
                  }
                }}
              >
                {it.icon}
                <span>{it.label}</span>
                {hasSub && <span className="k">›</span>}
                {!hasSub && it.shortcut && <span className="k">{it.shortcut}</span>}
              </div>
              {hasSub && sub?.entry === it && (
                <div
                  className="ctx"
                  role="menu"
                  aria-label={it.label}
                  aria-activedescendant={subActive >= 0 ? `ctx-sub-${subActive}` : undefined}
                  style={{ left: sub.x, top: sub.y }}
                  onMouseDown={(e) => e.stopPropagation()}
                >
                  {it.children!.map((c, j) =>
                    c.separator ? (
                      <div key={j} className="ctx-sep" />
                    ) : (
                      <div
                        key={j}
                        id={`ctx-sub-${j}`}
                        role="menuitem"
                        aria-disabled={c.disabled || undefined}
                        className={`ctx-item${c.danger ? ' danger' : ''}${j === subActive ? ' active' : ''}`}
                        onMouseEnter={() => setSubActive(j)}
                        onClick={(e) => {
                          e.stopPropagation();
                          onClose();
                          c.onClick?.();
                        }}
                      >
                        {c.icon}
                        <span>{c.label}</span>
                      </div>
                    ),
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
