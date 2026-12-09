import { useCallback, useSyncExternalStore, type ReactNode } from "react";
import { Link } from "react-router";
import { toast, ToastContainer, type ToastContentProps } from "react-toastify";

type ToastTone = "success" | "error";

interface ToastInput {
  message: string;
  tone?: ToastTone;
  action?: { label: string; to: string };
}

const TOAST_DURATION_MS = 4000;
const DESKTOP_QUERY = "(min-width: 1024px)";

function subscribeToDesktop(listener: () => void) {
  const query = window.matchMedia(DESKTOP_QUERY);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribeToDesktop, () => window.matchMedia(DESKTOP_QUERY).matches);
}

function ToastBody({ message, action, closeToast }: ToastInput & Partial<ToastContentProps>) {
  return (
    <div className="flex w-full items-center gap-3 text-sm">
      <p className="m-0 flex-1">{message}</p>
      {action && (
        <Link
          to={action.to}
          onClick={() => closeToast?.()}
          className="shrink-0 font-semibold text-indigo-200 hover:text-white"
        >
          {action.label}
        </Link>
      )}
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const isDesktop = useIsDesktop();
  return (
    <>
      {children}
      <ToastContainer
        position={isDesktop ? "top-right" : "bottom-center"}
        autoClose={TOAST_DURATION_MS}
        limit={3}
        theme="dark"
        newestOnTop={isDesktop}
        hideProgressBar
      />
    </>
  );
}

export function useToast() {
  return useCallback(({ message, tone = "success", action }: ToastInput) => {
    toast((props: ToastContentProps) => <ToastBody {...props} message={message} action={action} />, {
      type: tone,
      role: tone === "error" ? "alert" : "status",
    });
  }, []);
}
