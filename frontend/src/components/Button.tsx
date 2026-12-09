import type { ButtonHTMLAttributes } from "react";

export type ButtonVariant = "primary" | "secondary" | "danger" | "dangerOutline" | "ghost" | "link";

export type ButtonSize = "md" | "lg";

const base =
  "inline-flex items-center justify-center gap-2 rounded-[10px] border font-semibold leading-none whitespace-nowrap no-underline transition-colors cursor-pointer disabled:cursor-not-allowed";

const sizes: Record<ButtonSize, string> = {
  md: "min-h-11 px-[18px] text-[15px]",
  lg: "min-h-12 px-5 text-base lg:text-[15px]",
};

const linkSize = "min-h-11 px-2 text-sm";

const variants: Record<ButtonVariant, string> = {
  primary: "border-transparent bg-accent text-white hover:bg-accent-hover hover:text-white",
  secondary: "border-slate-300 bg-white text-slate-900 hover:bg-slate-50 hover:text-slate-900",
  danger: "border-transparent bg-danger text-white hover:bg-danger-hover hover:text-white",
  dangerOutline: "border-red-300 bg-white text-danger hover:bg-red-50 hover:text-danger",
  ghost: "border-transparent bg-transparent text-slate-700 hover:bg-slate-100 hover:text-slate-900",
  link: "border-transparent bg-transparent text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline",
};

const disabledLook = "disabled:border-slate-200 disabled:bg-slate-200 disabled:text-slate-600";
const busyLook = "disabled:opacity-90";

export function buttonClasses(variant: ButtonVariant = "primary", extra = "", size: ButtonSize = "md"): string {
  const sizeLook = variant === "link" ? linkSize : sizes[size];
  return `${base} ${sizeLook} ${variants[variant]} ${extra}`.trim();
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  loadingText?: string;
}

export function Button({
  variant = "primary",
  size = "md",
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
      className={buttonClasses(variant, `${loading ? busyLook : disabledLook} ${className}`, size)}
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
