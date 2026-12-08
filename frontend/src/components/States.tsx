import type { ReactNode } from "react";
import { isTryAgain } from "../lib/api";
import { Button } from "./Button";
import { ClockIcon, WarningIcon } from "./Icons";

export const BUSY_MESSAGE = "Busy – please try again. Nothing was changed.";

export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`rounded-md bg-slate-200 ${className}`} />;
}

export function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-[14px] border border-slate-200 bg-white p-5 ${className}`}>{children}</div>;
}

interface CenteredStateProps {
  icon: ReactNode;
  iconClassName: string;
  title: string;
  message?: ReactNode;
  action?: ReactNode;
  role?: "alert" | "status";
}

export function CenteredState({ icon, iconClassName, title, message, action, role }: CenteredStateProps) {
  return (
    <Panel className="flex flex-col items-center gap-2.5 px-6 py-8 text-center">
      <div role={role} className="contents">
        <div className={`flex size-13 items-center justify-center rounded-full ${iconClassName}`}>{icon}</div>
        <h2 className="m-0 text-lg font-bold">{title}</h2>
        {message && <p className="m-0 text-sm text-slate-600">{message}</p>}
      </div>
      {action && <div className="mt-1.5 flex flex-wrap justify-center gap-2.5">{action}</div>}
    </Panel>
  );
}

export function EmptyState({ icon, title, message, action }: Omit<CenteredStateProps, "iconClassName" | "role">) {
  return <CenteredState icon={icon} iconClassName="bg-accent-tint text-accent" title={title} message={message} action={action} />;
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  if (isTryAgain(error)) {
    return (
      <CenteredState
        role="alert"
        icon={<ClockIcon size={24} />}
        iconClassName="bg-amber-100 text-amber-800"
        title="Busy – please try again"
        message="The shop is busy right now. Nothing was changed."
        action={
          <Button variant="secondary" onClick={onRetry}>
            Try again
          </Button>
        }
      />
    );
  }

  return (
    <CenteredState
      role="alert"
      icon={<WarningIcon size={24} />}
      iconClassName="bg-red-100 text-danger"
      title="Something went wrong."
      message="We couldn't load this page."
      action={<Button onClick={onRetry}>Try again</Button>}
    />
  );
}
