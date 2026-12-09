import { useId, useState, type FormEvent } from "react";
import { Navigate } from "react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { customerEmailSchema } from "@fena/shared";
import { fetchMe, meQueryKey } from "../api/me";
import { Button } from "../components/Button";
import { Logo } from "../components/Header";
import { AlertCircleIcon } from "../components/Icons";
import { BUSY_MESSAGE } from "../components/States";
import { isTryAgain } from "../lib/api";
import { DEMO_CUSTOMERS } from "../lib/demo-customers";
import { setCustomerEmail, useCustomerEmail } from "../lib/session";

const INVALID_EMAIL_MESSAGE = "Enter a valid email address, like name@example.com";
const DESKTOP_QUERY = "(min-width: 1024px)";

export function ShopAsPage() {
  const rememberedEmail = useCustomerEmail();
  if (rememberedEmail) return <Navigate to="/products" replace />;

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-14 max-w-275 items-center px-4 lg:h-17 lg:px-6">
          <Logo />
        </div>
      </header>
      <main className="flex flex-1 flex-col items-center gap-3 px-4 py-8 lg:gap-4 lg:px-6 lg:py-24">
        <ShopAsForm />
      </main>
    </div>
  );
}

function ShopAsForm() {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [touched, setTouched] = useState(false);
  const [demoOpen] = useState(() => window.matchMedia(DESKTOP_QUERY).matches);
  const inputId = useId();
  const errorId = useId();

  const checkEmail = useMutation({
    mutationFn: fetchMe,
    onSuccess: (me) => {
      queryClient.setQueryData(meQueryKey(me.email), me);
      setCustomerEmail(me.email);
    },
  });

  const parsed = customerEmailSchema.safeParse(email);
  const isEmpty = email.trim() === "";
  const formatError = touched && !isEmpty && !parsed.success ? INVALID_EMAIL_MESSAGE : null;
  const serverError = checkEmail.error
    ? isTryAgain(checkEmail.error)
      ? BUSY_MESSAGE
      : checkEmail.error.message
    : null;
  const error = formatError ?? serverError;

  function onChange(value: string) {
    setEmail(value);
    if (checkEmail.error) checkEmail.reset();
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    setTouched(true);
    if (parsed.success) checkEmail.mutate(parsed.data);
  }

  function chooseDemoCustomer(demoEmail: string) {
    setEmail(demoEmail);
    setTouched(false);
    checkEmail.mutate(demoEmail);
  }

  const inputLook = error
    ? "border-2 border-red-600 px-[13px]"
    : "border border-slate-300 px-3.5";
  const busyLook = checkEmail.isPending ? "bg-slate-50 text-slate-600" : "bg-white text-slate-900";

  return (
    <>
      <form
        noValidate
        onSubmit={onSubmit}
        aria-busy={checkEmail.isPending || undefined}
        className="flex w-full max-w-110 flex-col gap-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] lg:gap-6 lg:p-10"
      >
        <div className="flex flex-col gap-2">
          <h1 className="m-0 text-2xl leading-tight font-bold tracking-tight lg:text-[26px]">Who's shopping?</h1>
          <p className="m-0 text-[15px] leading-normal text-slate-600">
            We use your email to show prices in your currency and to find your orders.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor={inputId} className="text-sm font-semibold">
            Email address
          </label>
          <input
            id={inputId}
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="you@example.com"
            value={email}
            readOnly={checkEmail.isPending}
            onChange={(event) => onChange(event.target.value)}
            onBlur={() => setTouched(true)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            className={`h-12 w-full rounded-[10px] text-base lg:h-11 lg:text-[15px] ${inputLook} ${busyLook}`}
          />
          {error && (
            <p id={errorId} role="alert" className="m-0 flex items-start gap-1.5 text-sm leading-snug text-danger">
              <AlertCircleIcon size={16} className="mt-0.5 shrink-0" />
              {error}
            </p>
          )}
        </div>
        <Button
          type="submit"
          className="w-full"
          disabled={isEmpty || (touched && !parsed.success)}
          loading={checkEmail.isPending}
          loadingText="Checking…"
        >
          Continue
        </Button>
      </form>

      <details
        open={demoOpen}
        className="w-full max-w-110 rounded-xl border border-slate-200 bg-white px-4 open:pb-3 lg:pt-1"
      >
        <summary className="flex min-h-12 cursor-pointer items-center text-sm font-semibold text-slate-700 lg:min-h-11">
          Demo customers
        </summary>
        <p className="m-0 mb-2 text-[13px] text-slate-600">For reviewers: pick a seed customer to sign in as them.</p>
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {DEMO_CUSTOMERS.map((customer) => {
            const selected = customer.email === email;
            const look = selected ? "border-accent-border bg-accent-tint" : "border-transparent bg-white hover:bg-slate-50";
            return (
              <li key={customer.email}>
                <button
                  type="button"
                  disabled={checkEmail.isPending}
                  onClick={() => chooseDemoCustomer(customer.email)}
                  className={`flex min-h-12 w-full cursor-pointer flex-col items-start justify-center gap-0.5 rounded-lg border px-3 py-2 text-left text-sm font-medium text-slate-900 disabled:cursor-not-allowed lg:flex-row lg:items-center lg:justify-between lg:gap-3 ${look}`}
                >
                  <span className="break-all">{customer.email}</span>
                  <span className="text-xs font-semibold text-slate-600">{customer.hint}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </details>
    </>
  );
}
