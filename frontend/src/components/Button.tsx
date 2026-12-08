import type { ButtonHTMLAttributes } from "react";

export type ButtonVariant = "primary" | "secondary" | "danger" | "dangerOutline" | "ghost" | "link";

const base =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] border px-[18px] text-[15px] font-semibold leading-none whitespace-nowrap no-underline transition-colors cursor-pointer disabled:cursor-not-allowed";

const variants: Record<ButtonVariant, string> = {
  primary: "border-transparent bg-accent text-white hover:bg-accent-hover hover:text-white",
  secondary: "border-slate-300 bg-white text-slate-900 hover:bg-slate-50 hover:text-slate-900",
  danger: "border-transparent bg-danger text-white hover:bg-danger-hover hover:text-white",
  dangerOutline: "border-red-300 bg-white text-danger hover:bg-red-50 hover:text-danger",
  ghost: "border-transparent bg-transparent text-slate-700 hover:bg-slate-100 hover:text-slate-900",
  link: "border-transparent bg-transparent px-2 text-sm text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline",
};

const disabledLook = "disabled:border-slate-200 disabled:bg-slate-200 disabled:text-slate-600";
const busyLook = "disabled:opacity-90";

export function buttonClasses(variant: ButtonVariant = "primary", extra = ""): string {
  return `${base} ${variants[variant]} ${extra}`.trim();
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  loading?: boolean;
  loadingText?: string;
}

export function Button({
  variant = "primary",
  loading = false,
  loadingText,
  className = "",
  disabled,
  children,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClasses(variant, `${loading ? busyLook : disabledLook} ${className}`)}
      {...rest}
    >
      {loading && <Spinner />}
      {loading && loadingText ? loadingText : children}
    </button>
  );
}

export function Spinner({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block size-4 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent ${className}`}
    />
  );
}
