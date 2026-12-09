import { formatTime } from "../lib/format";
import { formatCountdown, urgencyOf } from "../lib/time-left";
import { TimerIcon } from "./Icons";

const looks = {
  normal: { box: "border-slate-200 bg-white text-slate-700", time: "text-slate-900", icon: "text-accent", bar: "bg-accent", track: "bg-accent-tint" },
  warning: { box: "border-amber-300 bg-amber-50 text-amber-900", time: "text-amber-800", icon: "text-amber-700", bar: "bg-amber-700", track: "bg-amber-200" },
  critical: { box: "border-red-300 bg-red-50 text-red-900", time: "text-danger", icon: "text-danger", bar: "bg-danger", track: "bg-red-200" },
};

interface CountdownProps {
  seconds: number;
  totalSeconds: number;
  expiresAt: string;
}

export function Countdown({ seconds, totalSeconds, expiresAt }: CountdownProps) {
  const urgency = urgencyOf(seconds);
  const look = looks[urgency];
  const percent = totalSeconds > 0 ? Math.min(100, Math.round((seconds / totalSeconds) * 100)) : 0;

  return (
    <section aria-label="Payment window" className={`flex flex-col gap-2.5 rounded-[14px] border p-4 lg:gap-3.5 lg:px-6 lg:py-5 ${look.box}`}>
      <div className="flex flex-col gap-1 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between lg:gap-4">
        <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] lg:text-lg">
          <TimerIcon size={24} className={look.icon} />
          Complete payment within
          <strong className={`text-[32px] font-bold tracking-wide tabular-nums lg:text-[30px] ${look.time}`} aria-live="off">
            {formatCountdown(seconds)}
          </strong>
          {urgency !== "normal" && (
            <span className={`text-[13px] font-semibold ${look.time}`}>
              {urgency === "critical" ? "Less than 30 seconds left" : "Hurry – under 2 minutes"}
            </span>
          )}
        </p>
        <p className="m-0 text-sm opacity-80">Items and coupon are held until {formatTime(expiresAt)}</p>
      </div>
      <div
        role="progressbar"
        aria-label="Time left to pay"
        aria-valuemin={0}
        aria-valuemax={totalSeconds}
        aria-valuenow={seconds}
        aria-valuetext={`${formatCountdown(seconds)} left`}
        className={`h-1.5 overflow-hidden rounded-full ${look.track}`}
      >
        <div className={`h-full rounded-full transition-[width] duration-1000 ease-linear ${look.bar}`} style={{ width: `${percent}%` }} />
      </div>
    </section>
  );
}
