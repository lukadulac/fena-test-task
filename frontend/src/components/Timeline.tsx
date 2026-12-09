import type { ReactNode } from "react";
import type { TimelineStep, TimelineTone } from "../lib/timeline";
import { CartIcon, CheckIcon, CloseIcon, RefundIcon, TimerIcon } from "./Icons";

const dots: Record<TimelineTone, { look: string; icon: ReactNode }> = {
  placed: { look: "bg-accent-tint text-accent", icon: <CartIcon size={14} strokeWidth={2.4} /> },
  failed: { look: "bg-red-100 text-danger", icon: <CloseIcon size={12} strokeWidth={3} /> },
  paid: { look: "bg-green-700 text-white", icon: <CheckIcon size={14} strokeWidth={3} /> },
  refund: { look: "bg-blue-100 text-blue-700", icon: <RefundIcon size={14} strokeWidth={2.4} /> },
  pending: { look: "border-2 border-dashed border-slate-400 bg-white", icon: null },
  refunded: { look: "bg-purple-100 text-purple-800", icon: <RefundIcon size={14} strokeWidth={2.4} /> },
  expired: { look: "bg-slate-100 text-slate-600", icon: <TimerIcon size={14} strokeWidth={2.4} /> },
};

export function Timeline({ steps }: { steps: TimelineStep[] }) {
  return (
    <section
      aria-labelledby="timeline-heading"
      className="flex flex-col gap-4 rounded-[14px] border border-slate-200 bg-white p-4 lg:p-5"
    >
      <h2 id="timeline-heading" className="m-0 text-base font-semibold">
        Timeline
      </h2>
      <ol className="m-0 ml-3.5 flex list-none flex-col gap-4.5 border-l-2 border-slate-200 p-0">
        {steps.map((step) => (
          <li key={step.key} className="-ml-3.75 flex gap-3">
            <span aria-hidden="true" className={`flex size-7 shrink-0 items-center justify-center rounded-full ${dots[step.tone].look}`}>
              {dots[step.tone].icon}
            </span>
            <div>
              <p className={`m-0 text-[15px] font-semibold ${step.tone === "pending" ? "text-slate-600" : ""}`}>{step.title}</p>
              <p className="m-0 mt-0.5 text-[13px] text-slate-600">{step.detail}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
