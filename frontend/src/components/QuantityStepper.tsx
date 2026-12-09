interface QuantityStepperProps {
  value: number;
  max: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  label?: string;
}

export function QuantityStepper({ value, max, onChange, disabled = false, label = "Quantity" }: QuantityStepperProps) {
  const boxLook = disabled ? "border-slate-200 bg-slate-100" : "border-slate-300 bg-white";
  const buttonLook =
    "flex h-11.5 w-11 cursor-pointer items-center justify-center rounded-[10px] border-0 bg-transparent text-lg font-medium text-slate-900 disabled:cursor-not-allowed disabled:text-slate-400 lg:h-10.5";

  return (
    <div role="group" aria-label={label} className={`inline-flex shrink-0 items-center rounded-[10px] border ${boxLook}`}>
      <button
        type="button"
        aria-label="Decrease quantity"
        disabled={disabled || value <= 1}
        onClick={() => onChange(value - 1)}
        className={buttonLook}
      >
        −
      </button>
      <output aria-live="polite" className={`min-w-8 text-center text-[15px] font-semibold ${disabled ? "text-slate-500" : ""}`}>
        {value}
      </output>
      <button
        type="button"
        aria-label="Increase quantity"
        disabled={disabled || value >= max}
        onClick={() => onChange(value + 1)}
        className={buttonLook}
      >
        +
      </button>
    </div>
  );
}
