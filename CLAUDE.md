# CLAUDE.md – Fena Orders Module

Instructions and context for Claude Code. Read this fully before making changes. Reviewer-facing documentation is the [README](README.md) and [`docs/`](docs/); this file is the working agreement for the AI.

## Working agreement

- The developer is **Luka**. Communicate with him in **English**; code, commit messages and docs are in **English**.
- The brief asks for simple, reliable, well-justified solutions over clever ones.
- **Never introduce a new library or pattern without agreement**.
- An unclear business rule is a question for Luka: propose options, let him decide, then record it (see Definition of done).
- **Luka commits and pushes himself.** Suggest a one-line commit message and the commands; never run `git commit` / `git push` unless he asks in that moment.
- Code is written **without comments**; the "why" goes to the docs.

## Commands

Run **from the repository root**. If `pnpm` is not on the PATH: `npx pnpm@10.34.9 <command>` with Node 22.12 from `.nvmrc` (Node 22.12's bundled corepack fails its signature check).

```bash
pnpm install
pnpm infra:up / infra:down         # PostgreSQL :5433, Redis :6379, Mailpit :1025/:8025 (+ migrate container; always rebuilds)
pnpm dev                           # API :3000 + web :5173 + worker (expiry, outbox relay, emails, refunds; Bull Board :3001/queues)
pnpm dev:worker                    # worker only (when API and web run elsewhere)
pnpm typecheck                     # all workspaces
pnpm test                          # backend + frontend (Vitest); needs infra; uses fena_test
pnpm test:e2e                      # Playwright main flow; own API :3100 + web :5174 on fena_test
pnpm build                         # frontend production build
pnpm db:migrate --name <x>         # new migration after a schema change
pnpm --filter @fena/backend test   # one workspace
```

Database shell: `docker compose exec postgres psql -U fena -d fena` (test database: `fena_test`).

## Definition of done (every task)

1. `pnpm typecheck` and `pnpm test` pass. **Report the real output; never claim a check that was not run.**
2. New business behaviour has a test where it matters (pricing, transitions, concurrency, failures) – scenario choice over coverage. For important logic, check that the test fails when the rule is broken (mutation check).
3. UI changes are verified in a browser at 390 px and 1280 px – on the separate test stack (see Known pitfalls), never by placing orders in the dev database.
4. A new or changed business rule is agreed with Luka and recorded in [`docs/business-assumptions.md`](docs/business-assumptions.md); a technical choice in [`docs/decisions.md`](docs/decisions.md) (decision / why / trade-off). Update the README summary only if it changes the big picture.
5. Add a short entry to [`docs/process/development-log.md`](docs/process/development-log.md) and update "Status" below.
6. Explain the change to Luka (what and why) and suggest the commit.

## The assessment

Build the **Orders module** for an existing e-commerce project (customers and products exist):
order creation (known email, products, quantities, one eligible coupon, GB/IE only, VAT of the delivery country, review of the totals) · simulated payments that **expire after 10 minutes without the browser** · a confirmation email that **never delays or affects the payment** and is retried without loss · **full** simulated refunds · order management (list, details, statuses, actions).
The architecture must be production-minded: several instances, separate workloads, work independent of requests, concurrent customers, restarts and failures, growth.
Out of scope: authentication, customer/product management, real deployment, real third-party integrations.
Deliverables: repo, setup, architecture diagram, decisions/assumptions/limitations, automated tests, production readiness, AI-assisted development summary.

## Domain rules (agreed – change only with Luka)

Full list: [`docs/business-assumptions.md`](docs/business-assumptions.md). The ones code depends on:

- **Identity:** customer identified by the `X-Customer-Email` header; unknown email → `404 CUSTOMER_NOT_FOUND`. Another customer's order → `ORDER_NOT_FOUND`.
- **Pricing (server only, `pricing.service.ts`, pure):** currency = `orderCurrency`, VAT by `deliveryCountry` (GB 20 %, IE 23 %, in config, basis points). Per line: `net = unit × qty` → `discount = net × coupon %` (matching lines only) → `vat = (net − discount) × rate`; discount and VAT rounded per line **half-up**; totals are sums of lines. Integers in minor units only. Order stores a snapshot.
  Worked example (keep as a test): Aoife, IE/EUR, `HOME15`, Oak Dining Table + Headphones → net 93899, discount 9735, VAT 19358, **total 103522 (€1,035.22)**.
- **Coupons:** one per order, looked up per customer; expired → rejected; a category coupon needs a matching line; reserved at "Place order", released on expiry, used up when paid, **not returned after a refund**.
- **Stock:** reserved at "Place order" with a conditional decrement; `allowSellingWhenOutOfStock` = unlimited backorder (stock may go negative); returned on expiry and refund.
- **Statuses:** payment `PENDING → PAID | EXPIRED`, `PAID → REFUND_PENDING → REFUNDED`; order `AWAITING_PAYMENT → CONFIRMED → REFUNDED` or `→ CANCELLED`. A failed payment keeps the order `PENDING` until the deadline.
- **Counters** (same transaction as the status change): paid → completed +1, refunded → completed −1, expired → abandoned +1; no blocking rules.
- **Seed data** (`database/seed-data/`) is test data: Monitor `prd_004` has 1 in stock, Bookshelf GBP only, Desk Lamp EUR only, Keyboard 0 and not sellable, Sofa 0 and sellable, `TECH20` expired for Aoife but valid for Harry and Conor.

## Architecture rules

Details: [`docs/architecture.md`](docs/architecture.md), [`docs/decisions.md`](docs/decisions.md).

- **PostgreSQL is the only state.** Every transition, reservation and deadline check is a conditional update or a row lock inside a transaction; Redis holds only queues.
- **One global lock order:** order row → product rows (sorted by product id, plain string compare) → coupon → customer.
- **Deadlines use the database clock** (`now()` in SQL) for payment and expiry.
- **Side effects go through the transactional outbox** (`OutboxEvent` written in the same transaction) → relay (2 s, `SKIP LOCKED`, `jobId` = event id) → BullMQ queue → job. Jobs must be idempotent (check status under a lock before acting).
- **The worker is a separate process** (`backend/src/worker.ts`): queues `maintenance` (expiry 15 s, relay 2 s), `emails`, `refunds`; schedulers via `upsertJobScheduler`.
- **The server decides what the UI may do:** `actions` per order, `serverTime` for countdowns; the frontend never calculates money and never infers allowed actions from statuses.
- Busy database (Prisma `P2028` / `P2034`) → `503 TRY_AGAIN`. Conflicts → `422` with the quote's error codes. Errors are `{ error: { code, message, details? } }`.

## Code structure and conventions

```
backend/src    server.ts (API) · worker.ts · app.ts · config.ts (Zod env)
               routes → controllers (validate, map HTTP) → services (all business logic; no express)
               jobs/ (queues, relay, workers, re-drive) · providers/ (payment fake, email SMTP) · errors/
backend/tests  Vitest + Supertest against fena_test; helpers/database.ts (resetDatabase, lock helpers)
frontend/src   pages/ (screens) · components/ (UI, props only) · api/ (TanStack Query hooks) · lib/ (pure logic + tests)
shared/src     API contract: types and Zod schemas (consumed as TS source)
database/      Prisma schema, migrations, client, seed (@fena/database)
e2e/           Playwright: config, global-setup (migrate + reset fena_test), tests/
docs/          architecture, decisions, business assumptions, testing, limitations, specs/, process/
```

- Services use Prisma directly (no repository layer – deliberate).
- Frontend types come only from `@fena/shared`. Request bodies use the **input** types (`QuoteRequestInput` = `z.input`), not the parsed output types.
- **Mobile-first:** unprefixed Tailwind classes are the mobile layout; desktop only with `lg:` (1024 px); no `sm:`/`md:` layout switches.
- Size and look variants are props (`Button` `variant` + `size`, `ProductThumb` `size`), never extra classes passed over a component's base classes.
- Toasts only through `useToast()` (react-toastify behind it). Dialogs use native `<dialog>`.

## Known pitfalls

Lessons from this project – check these before reporting a task as done.

- **Two Tailwind classes for the same property** (`min-h-11` + `min-h-12`, `hidden` + `flex`, two `rounded-*`): the stylesheet order decides, not the class order. Use variants/props or conditional rendering.
- **Tailwind v4 only emits colour variables that are used**; third-party CSS variables (e.g. `--toastify-*`) need hex values, not `var(--color-…)`.
- **`pnpm <script>` from a sub-folder** fails with `spawn <script> EACCES` – run from the root.
- **No worker → no emails.** Paid orders leave `OutboxEvent` rows unpublished and notifications `PENDING`; starting the worker (`pnpm dev` or `pnpm dev:worker`) sends them.
- **Browser checks:** Luka usually runs `pnpm dev` himself. Do not start dev servers in the background on his ports. For verification start a separate API (`API_PORT=3100 DATABASE_URL=<fena_test>`, optional `PAYMENT_WINDOW_MINUTES=1`) and web (`API_PROXY_TARGET=http://localhost:3100 WEB_PORT=5174 vite --bypass-lock`), reset `fena_test` first, stop both afterwards. If his localStorage is touched, restore it.
- **`pnpm test` and `pnpm test:e2e` both reset `fena_test`** – never run them at the same time.
- **Playwright strict mode:** the hidden mobile menu repeats header text ("Shopping as") – scope locators (e.g. to the "Main" navigation).
- **`useSyncExternalStore` needs a stable snapshot** – cache the parsed value (see `lib/cart-store.ts`), or React re-renders forever.
- **Docker:** `pnpm infra:up` rebuilds the migrate image; without `--build` new migrations are not applied. PostgreSQL is on host port **5433**.
- **Tests written next to the code can pass without proving anything** – take expected values from the spec, and mutation-check important rules.

## Status

- All features done: order creation, payments and expiry, worker and emails, refunds, frontend (all screens), Playwright e2e. Backend 190 tests, frontend 46, e2e 1; mutation checks done (backend and frontend 25/25).
- Docs done: README for reviewers, `docs/` (architecture + diagram, decisions, assumptions, testing, limitations and production, specs, development log).
- Open: final manual run-through with `pnpm dev` (refund and both emails in Mailpit), Luka's review of the README, submission by Friday 11 December.
