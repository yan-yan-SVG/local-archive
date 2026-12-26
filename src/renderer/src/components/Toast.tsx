import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

type Kind = 'info' | 'error' | 'success';
interface ToastItem {
  id: number;
  msg: string;
  kind: Kind;
  /** 正在退场：先淡出再移除，见 EXIT_MS */
  leaving?: boolean;
}

const Ctx = createContext<(msg: string, kind?: Kind) => void>(() => {});
export const useToast = () => useContext(Ctx);

let seq = 0;

/** 与 CSS 里 .toast[data-leaving] 的退场时长一致（--motion-2 = 160ms） */
const EXIT_MS = 160;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  /** 关闭提示：先标记退场让它淡出，动画走完再真正移除 */
  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    window.setTimeout(() => {
      setItems((prev) => prev.filter((t) => t.id !== id));
    }, EXIT_MS);
  }, []);

  const push = useCallback((msg: string, kind: Kind = 'info') => {
    seq += 1;
    const id = seq;
    setItems((prev) => [...prev, { id, msg, kind }]);
    window.setTimeout(() => {
      dismiss(id);
    }, kind === 'error' ? 5200 : 2800);
  }, [dismiss]);

  const value = useMemo(() => push, [push]);

  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="toasts">
        {items.map((t) => (
          <div
            key={t.id}
            className={`toast ${t.kind}`}
            data-leaving={t.leaving ? '' : undefined}
            role="status"
          >
            <div className="row" style={{ gap: 8 }}>
              <span style={{ display: 'flex', flex: '0 0 auto' }}>
                {t.kind === 'error' ? (
                  <AlertTriangle size={15} color="var(--danger)" />
                ) : t.kind === 'success' ? (
                  <CheckCircle2 size={15} color="var(--ok)" />
                ) : (
                  <Info size={15} color="var(--accent)" />
                )}
              </span>
              <span style={{ flex: 1 }}>{t.msg}</span>
              <button
                className="btn ghost icon sm"
                onClick={() => dismiss(t.id)}
                aria-label="关闭提示"
              >
                <X size={13} />
              </button>
            </div>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
