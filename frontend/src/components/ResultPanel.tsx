import type { ReactNode } from "react";

const iconLooks = {
  success: "bg-green-100 text-green-700",
  neutral: "bg-slate-100 text-slate-600",
  info: "bg-blue-100 text-blue-700",
};

interface ResultPanelProps {
  tone: keyof typeof iconLooks;
  icon: ReactNode;
  title: string;
  children?: ReactNode;
  actions: ReactNode;
}

export function ResultPanel({ tone, icon, title, children, actions }: ResultPanelProps) {
  return (
    <section className="flex flex-col items-center gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-8 text-center lg:px-8">
      <div role="status" className="contents">
        <div className={`mb-1 flex size-16 items-center justify-center rounded-full ${iconLooks[tone]}`}>{icon}</div>
        <h2 className="m-0 text-xl font-bold lg:text-[21px]">{title}</h2>
        {children}
      </div>
      <div className="mt-3 flex w-full max-w-sm flex-col gap-2.5">{actions}</div>
    </section>
  );
}
