import type { ReactNode } from "react";

export function PageTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-2 lg:mb-8 lg:flex-row lg:items-end lg:justify-between">
      <h1 className="m-0 text-2xl font-bold tracking-tight lg:text-[28px]">{children}</h1>
      {aside}
    </div>
  );
}
