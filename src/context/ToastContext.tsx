import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { cn } from '../lib/format';

export type ToastKind = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

interface ToastValue {
  toast: (message: string, kind?: ToastKind) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
}

const ToastContext = createContext<ToastValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => {
    setItems((list) => list.filter((it) => it.id !== id));
  }, []);

  const toast = useCallback(
    (message: string, kind: ToastKind = 'info') => {
      if (!message) return;
      const id = ++seq.current;
      setItems((list) => [...list.slice(-3), { id, kind, message }]);
      window.setTimeout(() => dismiss(id), kind === 'error' ? 5200 : 3600);
    },
    [dismiss]
  );

  const value = useMemo<ToastValue>(
    () => ({
      toast,
      success: (m) => toast(m, 'success'),
      error: (m) => toast(m, 'error'),
      info: (m) => toast(m, 'info'),
    }),
    [toast]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="no-print pointer-events-none fixed inset-x-0 bottom-20 z-[100] flex flex-col items-center gap-2 px-4 sm:bottom-6"
      >
        {items.map((it) => (
          <div
            key={it.id}
            role="status"
            className={cn(
              'pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-2xl border px-4 py-3 text-sm font-medium shadow-lift backdrop-blur-md animate-slide-in-end',
              it.kind === 'success' && 'border-success/30 bg-surface/95 text-ink',
              it.kind === 'error' && 'border-danger/35 bg-surface/95 text-ink',
              it.kind === 'info' && 'border-line bg-surface/95 text-ink'
            )}
          >
            <span className="mt-0.5 shrink-0">
              {it.kind === 'success' && <CheckCircle2 className="h-5 w-5 text-success" />}
              {it.kind === 'error' && <AlertCircle className="h-5 w-5 text-danger" />}
              {it.kind === 'info' && <Info className="h-5 w-5 text-brand" />}
            </span>
            <span className="flex-1 leading-relaxed">{it.message}</span>
            <button
              type="button"
              onClick={() => dismiss(it.id)}
              className="shrink-0 rounded-lg p-1 text-muted transition-colors hover:bg-surface-2 hover:text-ink"
              aria-label="close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
