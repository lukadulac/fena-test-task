import { useEffect, useId, useState, type FormEvent } from "react";
import type { CouponInfo } from "@fena/shared";
import { formatCouponScope } from "../lib/format";
import { Button, Spinner } from "./Button";
import { AlertCircleIcon, CheckIcon } from "./Icons";

export interface CouponError {
  code: string;
  message: string;
}

interface CouponPanelProps {
  applied: CouponInfo | null;
  pendingCode: string | null;
  error: CouponError | null;
  available: CouponInfo[];
  onApply: (code: string) => void;
  onRemove: () => void;
  onEdit: () => void;
}

export function CouponPanel({ applied, pendingCode, error, available, onApply, onRemove, onEdit }: CouponPanelProps) {
  const [value, setValue] = useState("");
  const inputId = useId();
  const errorId = useId();

  useEffect(() => {
    if (error) setValue(error.code);
  }, [error]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (value.trim() === "") return;
    onApply(value);
    setValue("");
  }

  const chips = available.filter((coupon) => coupon.code !== applied?.code && coupon.code !== pendingCode);
  const inputLook = error ? "border-2 border-red-600 px-[13px]" : "border border-slate-300 px-3.5";

  return (
    <section
      aria-labelledby={`${inputId}-heading`}
      className="flex flex-col gap-3 rounded-[14px] border border-slate-200 bg-white p-4 lg:p-5"
    >
      <h2 id={`${inputId}-heading`} className="m-0 text-base font-semibold">
        Coupon
      </h2>

      {applied && (
        <div className="flex items-center justify-between gap-2 rounded-[10px] border border-indigo-200 bg-accent-tint py-1 pr-1 pl-3">
          <p className="m-0 flex items-center gap-2 text-sm text-indigo-800">
            <CheckIcon size={18} strokeWidth={2.2} className="shrink-0" />
            <span>
              <b>{applied.code}</b> – {formatCouponScope(applied)}
            </span>
          </p>
          <button
            type="button"
            onClick={onRemove}
            className="min-h-11 cursor-pointer rounded-lg border-0 bg-transparent px-2.5 text-sm font-semibold text-slate-700 hover:bg-indigo-100"
          >
            Remove
          </button>
        </div>
      )}

      {!applied && pendingCode && (
        <p role="status" className="m-0 flex min-h-11 items-center gap-2 text-sm text-accent">
          <Spinner />
          Applying {pendingCode}…
        </p>
      )}

      {!applied && !pendingCode && (
        <form noValidate onSubmit={submit} className="flex flex-col gap-2">
          <label htmlFor={inputId} className="text-sm font-semibold">
            Coupon code
          </label>
          <div className="flex gap-2">
            <input
              id={inputId}
              value={value}
              onChange={(event) => {
                setValue(event.target.value);
                if (error) onEdit();
              }}
              placeholder="e.g. WELCOME10"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              className={`h-12 min-w-0 flex-1 rounded-[10px] bg-white text-base font-medium uppercase placeholder:normal-case lg:h-11 lg:text-[15px] ${inputLook}`}
            />
            <Button type="submit" variant="secondary" disabled={value.trim() === ""}>
              Apply
            </Button>
          </div>
          {error && (
            <p id={errorId} role="alert" className="m-0 flex items-start gap-1.5 text-[13px] leading-snug text-danger">
              <AlertCircleIcon size={16} className="mt-px shrink-0" />
              {error.message}
            </p>
          )}
        </form>
      )}

      {applied && (
        <p className="m-0 text-[13px] text-slate-600">One coupon per order. Applying another replaces this one.</p>
      )}

      {chips.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {chips.map((coupon) => (
            <button
              key={coupon.code}
              type="button"
              onClick={() => onApply(coupon.code)}
              className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-indigo-300 bg-accent-tint px-3 text-[13px] font-medium text-indigo-800 hover:bg-indigo-100 lg:min-h-9"
            >
              <b className="font-bold">{coupon.code}</b> · {formatCouponScope(coupon)}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
