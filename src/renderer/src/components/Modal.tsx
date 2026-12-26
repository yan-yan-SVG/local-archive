import { useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';
import { X } from 'lucide-react';

interface Props {
  title: string;
  icon?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  /**
   * 把「请关闭」的句柄暴露给父组件。页脚里的取消/确定按钮应当调用它，
   * 而不是直接调onClose —— 直接调会跳过退场动画，弹窗就又「啪」地消失了。
   */
  closeRef?: Ref<() => void>;
}

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** 与 CSS 里 .mask[data-closing] 的退场时长保持一致（--motion-2 = 160ms）。 */
const EXIT_MS = 160;

export function Modal({ title, icon, onClose, children, footer, wide, closeRef }: Props) {
  const panelRef = useRef<HTMLDivElement>(null);
  const restoreRef = useRef<HTMLElement | null>(null);
  // 关闭时不能立刻卸载，否则退场动画永远看不见，弹窗会「啪」地消失。
  // 先挂 160ms 让动画跑完，再通知父组件真正移除。
  const [closing, setClosing] = useState(false);
  const doneRef = useRef(onClose);
  doneRef.current = onClose;

  const requestClose = useCallback(() => {
    if (closing) return;
    setClosing(true);
    window.setTimeout(() => doneRef.current(), EXIT_MS);
  }, [closing]);

  useImperativeHandle(closeRef, () => requestClose, [requestClose]);

  useEffect(() => {
    // 记住打开前的焦点，关闭后归还（WCAG 2.4.3焦点顺序）
    restoreRef.current = document.activeElement as HTMLElement | null;

    // 背景锁滚动，避免模态下页面还能滚
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const getFocusable = () =>
      Array.from(panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      );

    // 打开时把焦点移入面板（第一个可聚焦元素，或面板本身）
    const first = getFocusable()[0];
    (first ?? panelRef.current)?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        requestClose();
        return;
      }
      // 焦点陷阱（WCAG 2.1.2）：Tab 不能跑到背景内容上
      if (e.key !== 'Tab') return;
      const list = getFocusable();
      if (list.length === 0) {
        e.preventDefault();
        panelRef.current?.focus();
        return;
      }
      const head = list[0];
      const tail = list[list.length - 1];
      if (e.shiftKey && document.activeElement === head) {
        e.preventDefault();
        tail.focus();
      } else if (!e.shiftKey && document.activeElement === tail) {
        e.preventDefault();
        head.focus();
      }
    };

    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = prevOverflow;
      // 关闭后焦点归还到触发元素
      restoreRef.current?.focus?.();
    };
  }, [onClose]);

  return (
    <div
      className="mask"
      data-closing={closing ? '' : undefined}
      onMouseDown={(e) => e.target === e.currentTarget && requestClose()}
    >
      <div
        ref={panelRef}
        className={`modal${wide ? ' wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
      >
        <div className="m-head">
          {icon}
          <span style={{ flex: 1 }}>{title}</span>
          <button className="btn ghost icon sm" onClick={requestClose} aria-label="关闭">
            <X size={14} />
          </button>
        </div>
        <div className="m-body">{children}</div>
        {footer && <div className="m-foot">{footer}</div>}
      </div>
    </div>
  );
}