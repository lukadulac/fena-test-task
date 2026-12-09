import type { Currency, PaymentAttemptInfo } from "@fena/shared";
import { formatMoney, formatTime } from "../lib/format";
import { CheckIcon, CloseIcon } from "./Icons";

export function PaymentHistory({
  attempts,
  currency,
  separated = true,
}: {
  attempts: PaymentAttemptInfo[];
  currency: Currency;
  separated?: boolean;
}) {
  if (attempts.length === 0) return null;

  return (
    <div className={`flex flex-col gap-2.5 ${separated ? "border-t border-slate-100 pt-3 lg:pt-4" : ""}`}>
      <h3 className="m-0 text-sm font-semibold text-slate-700">Payment history</h3>
      <ol className="m-0 flex list-none flex-col gap-2 p-0">
        {attempts.map((attempt) => {
          const failed = attempt.status === "FAILED";
          return (
            <li
              key={attempt.id}
              className="flex items-start gap-2.5 rounded-[10px] border border-slate-200 p-3 text-sm leading-snug lg:items-center lg:gap-3 lg:px-3.5"
            >
              <span
                aria-hidden="true"
                className={`inline-flex size-6 shrink-0 items-center justify-center rounded-full ${failed ? "bg-red-100 text-danger" : "bg-green-100 text-green-700"}`}
              >
                {failed ? <CloseIcon size={13} strokeWidth={2.6} /> : <CheckIcon size={14} strokeWidth={2.6} />}
              </span>
              <span className="flex-1">
                <strong className={failed ? "text-red-800" : "text-green-800"}>{failed ? "Failed" : "Succeeded"}</strong>
                {attempt.failureReason && ` – ${attempt.failureReason}`}
                <span className="block text-slate-600 lg:hidden">
                  {formatMoney(attempt.amountMinor, currency)} · {formatTime(attempt.createdAt)}
                </span>
              </span>
              <span className="hidden text-slate-700 tabular-nums lg:inline">{formatMoney(attempt.amountMinor, currency)}</span>
              <span className="hidden text-slate-600 tabular-nums lg:inline">{formatTime(attempt.createdAt)}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
