import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { AlertCircleIcon, CheckIcon } from "./Icons";

type ToastTone = "success" | "error";

interface ToastInput {
  message: string;
  tone?: ToastTone;
  action?: { label: string; to: string };
}

interface ToastItem extends ToastInput {
  id: number;
}

const TOAST_DURATION_MS = 4000;

const ToastContext = createContext<((toast: ToastInput) => void) | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback((toast: ToastInput) => {
    const id = nextId.current++;
    setToasts((current) => [...current.slice(-2), { ...toast, id }]);
  }, []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col gap-2 lg:inset-x-auto lg:top-20 lg:right-6 lg:bottom-auto lg:w-90"
      >
        {toasts.map((toast) => (
          <Toast key={toast.id} toast={toast} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function Toast({ toast, onDismiss }: { toast: ToastItem; onDismiss: (id: number) => void }) {
  useEffect(() => {
    const timer = setTimeout(() => onDismiss(toast.id), TOAST_DURATION_MS);
    return () => clearTimeout(timer);
  }, [toast.id, onDismiss]);

  const isError = toast.tone === "error";

  return (
    <div
      role="status"
      className="pointer-events-auto flex items-center gap-3 rounded-xl bg-slate-900 px-4 py-3.5 text-sm text-white shadow-[0_10px_30px_rgba(15,23,42,0.18)]"
    >
      {isError ? (
        <AlertCircleIcon className="shrink-0 text-red-300" strokeWidth={2.2} />
      ) : (
        <CheckIcon className="shrink-0 text-green-300" strokeWidth={2.2} />
      )}
      <p className="m-0 flex-1">{toast.message}</p>
      {toast.action && (
        <Link
          to={toast.action.to}
          onClick={() => onDismiss(toast.id)}
          className="shrink-0 font-semibold text-indigo-200 hover:text-white"
        >
          {toast.action.label}
        </Link>
      )}
    </div>
  );
}

export function useToast() {
  const show = useContext(ToastContext);
  if (!show) throw new Error("useToast must be used inside ToastProvider");
  return show;
}
