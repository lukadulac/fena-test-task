# CLAUDE.md — Fena Orders Module (test task)

Context for Claude Code. Read this fully before making changes.

## Working agreement

- The developer is **Luka**. Communicate with him in **Serbian (Latin script)**; code, comments, commit messages and docs are in **English**.
- This is a job assessment for **Fena — "Product-Minded JavaScript Developer (Mid-level)"**. Deadline: **Friday, 11 December 2026**.
- Luka must be able to understand and explain every line and decision. Before larger changes, briefly explain the approach and trade-offs; don't silently introduce new libraries or patterns.
- Prefer simple, reliable, well-justified solutions over clever or complex ones (the assessment says this explicitly).
- When a business rule is unclear, propose an assumption, agree it with Luka, and record it in the README "Business assumptions" section.
- Keep a short log of representative AI interactions for the README "AI-assisted development" section (the assessment asks for it).

## Commands

Run from the repo root. If `pnpm` is not installed globally, use `npx pnpm@10.34.9 <command>` (Node 22.12's bundled corepack fails its signature check).

```bash
pnpm install                       # install all workspaces
pnpm infra:up / pnpm infra:down    # Postgres, Redis, Mailpit (Docker; Docker Desktop must be running)
pnpm dev                           # backend API :3000 + frontend :5173
pnpm dev:worker                    # background worker
pnpm typecheck                     # tsc in backend, frontend, shared, database
pnpm test                          # Vitest (backend) – needs `pnpm infra:up`, uses TEST_DATABASE_URL (fena_test)
pnpm build                         # frontend production build
pnpm db:migrate --name <x>         # new migration after schema change (dev)
pnpm db:deploy / db:seed / db:reset / db:studio
pnpm --filter @fena/backend test   # one workspace only
```

Mailpit UI: http://localhost:8025. Postgres (host port 5433): `docker compose exec postgres psql -U fena -d fena` (test DB: `fena_test`).

## Definition of done (every task)

1. `pnpm typecheck` and `pnpm test` pass. Report real output; never claim a check that was not run.
2. New business behaviour has a test where it matters (pricing, transitions, concurrency, failures). Scenario choice over coverage.
3. A new or changed business rule is agreed with Luka and written to README "Business assumptions". A new technical choice goes to README "Technical decisions" (decision / why / trade-off).
4. "Current status" in this file is updated.
5. Luka can explain the change: summarise what changed and why, in Serbian.
6. Suggest a commit message and the commands. **Luka commits and pushes himself; never run `git commit` / `git push` unless he asks in that moment.**

## The assessment in short

We joined an existing e-commerce project (customers and products already exist) and must design and build the **Orders module**:

1. **Order creation**: customer picks products and quantities, must provide an email (unknown email → order rejected), can apply an eligible coupon. Orders only for UK (GB) and Ireland (IE). Standard VAT of the delivery country applies to all products. Customer can review products, quantities, discounts, taxes and total.
2. **Payments**: simulate successful and failed payments. An order unpaid **10 minutes after creation** must automatically get payment status `expired`, **independently of the browser / customer activity**. No real provider.
3. **Order confirmation**: after successful payment send a confirmation email with order details. Email must **not delay** payment completion, email failures must **not affect** payment/order status, temporary failures must be retried without losing notifications. Email can be simulated locally.
4. **Refunds**: full refund of a paid order, simulated. No partial refunds.
5. **Order management**: list orders, view details, see current order and payment statuses, perform available actions.

Architecture must be designed for production: multiple instances, different workloads, work independent of API requests, concurrent customers, restarts/failures, future growth. Queues/workers/scheduled jobs may be local or simulated (if simulated, demonstrate behaviour).

**Deliverables**: GitHub repo, setup instructions, high-level production architecture diagram (+ what is implemented / simulated / needed for production), technical decisions & assumptions & limitations, automated tests (scenario choice matters more than coverage), production readiness notes, AI-assisted development summary with examples. Keep docs practical and concise.

Out of scope: registration, authentication, access management, customer management, product management, real deployment, real third-party integrations. Visual design is not a priority; functionality, usability and responsiveness are.

## Existing data structures (from the assessment)

Customer: `id`, `name`, `email`, `deliveryCountry: "GB" | "IE"`, `orderCurrency: "GBP" | "EUR"`, `completedOrdersCount`, `abandonedOrdersCount`, `discountCoupons: DiscountCoupon[]`
DiscountCoupon: `code`, `expired: boolean`, `discountPercentage: number`, `category: "furniture" | "electronics" | null`
Product: `id`, `name`, `shortDescription`, `inStock`, `allowSellingWhenOutOfStock`, `category: "furniture" | "electronics" | null`, `priceList: { gbpMinor?: number; eurMinor?: number }`
Prices are in **minor units** and **exclude VAT**. We may extend these structures where appropriate.

## Seed data

No seed file was provided; Fena (Gosia) confirmed we create our own. Files: `database/seed-data/customers.json` (6 customers) and `products.json` (10 products). They deliberately cover edge cases:

- Customers: Oliver (GB/GBP, valid `WELCOME10` + expired `SUMMER25`), Aoife (IE/EUR, furniture `HOME15` + expired `TECH20`), Harry (**GB/EUR** – country and currency differ), Siobhan (**IE/GBP**, no coupons), Emily (6 abandoned, 0 completed), Conor (several valid coupons). The same coupon code exists on different customers with different states → coupons are always looked up **per customer**.
- Products: normal items in both categories; Monitor `prd_004` with **1 in stock** (concurrency test); Bookshelf `prd_005` **GBP only**; Desk Lamp `prd_006` **EUR only**; Keyboard `prd_007` **0 stock, not sellable**; Sofa `prd_008` **0 stock, sellable** (`allowSellingWhenOutOfStock`); Tote `prd_009` and Gift Card Sleeve `prd_010` with **category null**; Sleeve has odd prices (333 / 417) for rounding tests.

## Agreed user flow ("Option A")

1. **Identify by email first** ("Shop as: email"). App checks the customer exists. Not a login – no password. Email kept in the browser with a "Not you? Change" link. Reason: prices depend on the customer (currency + VAT), so the catalog can show correct prices and unavailable products from the start instead of surprising the customer at checkout.
2. **Catalog** shows prices in the customer's currency **including VAT**; products without a price in that currency are shown as "Not available in your region"; non-sellable out-of-stock products as "Out of stock".
3. **Cart lives only in the browser** (state + localStorage). Add to cart does **not** touch the server and creates nothing.
4. **Form 1 – Create order**: items, quantities, optional coupon, and a review (net, discount, VAT, total) computed by the server via a quote endpoint (no DB write). Clicking **"Place order"** creates the order: `PENDING`, stock and coupon reserved, prices/VAT snapshotted, 10-minute deadline starts.
5. **Form 2 – Payment**: countdown ("Complete payment within 09:42", display only – the server is the authority). Two buttons: "Simulate successful payment" / "Simulate failed payment". A failed attempt keeps the order `PENDING` and can be retried until the deadline. No action for 10 minutes → `EXPIRED`.
6. **My orders**: orders filtered by the identified email; details, statuses and available actions ("Pay now" while pending, "Request refund" when paid).

Future improvement (document only, do not implement): geo-IP based *indicative* prices for anonymous visitors, switching to the customer's real values once identified.

## Statuses (agreed)

**Payment status** (field on order): `PENDING` → `PAID` | `EXPIRED`; `PAID` → `REFUND_PENDING` → `REFUNDED`.
**Order status**: `AWAITING_PAYMENT` → `CONFIRMED` (paid) → `REFUNDED`; `AWAITING_PAYMENT` → `CANCELLED` (expired).
**Payment attempts**: separate table, each attempt `SUCCEEDED` or `FAILED`.

Decisions:
- A failed payment does **not** end the order; retry allowed within the 10 minutes.
- Refund is **asynchronous**: request → `REFUND_PENDING`, a worker processes it via the fake payment provider → `REFUNDED`.
- All transitions are **atomic conditional updates** (e.g. `PENDING → PAID` only if currently `PENDING` and `expires_at > now()`), which also resolves the payment-vs-expiry race.

## Pricing rules (agreed)

- Order currency = `customer.orderCurrency`; VAT rate by `customer.deliveryCountry`. A GB customer may pay in EUR.
- VAT rates in config, not scattered in code: **GB 20%, IE 23%** (standard rates, verified Dec 2026).
- A product without a price in the order currency cannot be ordered (API rejects it too).
- Calculation **per line**: `net = unitPrice × qty` → `discount = net × coupon%` (only if the coupon applies to that line) → `taxable = net − discount` → `vat = taxable × rate` → `lineTotal = taxable + vat`. Order totals = sums of lines. Discount is applied **before** VAT.
- All money is integer minor units. Discount and VAT are rounded **per line, half-up**; totals sum the rounded values.
- The order stores a **snapshot**: unit prices, VAT rate, coupon code and percentage at creation time.
- Pricing logic lives only on the server (`pricing.service.ts`, pure functions). The frontend never calculates money; it calls the quote endpoint.

Worked example (use as a test case): Aoife (IE/EUR, `HOME15` furniture) buys Oak Dining Table (64900) + Headphones (28999):
Table: net 64900, discount 9735, taxable 55165, VAT 12688, total 67853. Headphones: net 28999, discount 0, VAT 6670, total 35669. **Order: net 93899, discount 9735, VAT 19358, total 103522 (€1,035.22).**

## Coupons (agreed)

- At most **one coupon per order**; looked up within the customer's own coupons.
- `expired: true` → rejected.
- Category coupon applies only to lines of that category; if no line matches → reject with a clear message (e.g. "This coupon applies to furniture only"). `category: null` → applies to all lines.
- **Single-use with reservation**: reserved when the order is created (cannot be in two active orders at once), released when the order expires, consumed (`expired = true`) when paid, stays consumed after a refund.

## Stock (agreed)

- Reserved **at order creation** with an atomic conditional decrement (enough stock, or `allowSellingWhenOutOfStock`). Two customers buying the last Monitor → exactly one succeeds.
- Released when the order expires or is refunded.
- `allowSellingWhenOutOfStock = true` → **unlimited backorders**, `inStock` may go negative (agreed with Luka: no `backorderLimit` – the existing field is a boolean, product management is out of scope, and the reservation stays a single plain Prisma `updateMany`). Documented in README assumptions + limitations.

## Customer counters (agreed)

- Paid → `completedOrdersCount + 1`; expired → `abandonedOrdersCount + 1`; refunded → `completedOrdersCount − 1`.
- Updated in the same transaction as the status change (never double-counted).
- No blocking based on abandoned orders (no such rule in requirements) – documented assumption.

## Architecture (agreed)

Components:
- **Web app** (React): UI, browser cart, calls the API. No business logic.
- **API** (Express, stateless, N instances): validates input, runs services, writes to the DB.
- **PostgreSQL**: single source of truth – orders, stock, coupons, payment attempts, **outbox** table, notification status.
- **Redis + BullMQ**: job queue (retries with exponential backoff, repeatable jobs, failed-job retention, Bull Board dashboard).
- **Worker** (separate process, same codebase, `src/worker.ts`): outbox relay, order expiry, email sending, refund processing. Scales independently.
- **Email provider**: Mailpit locally (SMTP catcher, UI at :8025) + `EMAIL_FAILURE_RATE` env to inject failures and demonstrate retries.
- **Payment provider**: `FakePaymentProvider` behind an interface.

Key mechanisms:
1. **Atomic DB operations** for stock, coupon reservation and status transitions (conditional updates / transactions).
2. **Transactional outbox**: on payment success, `PAID` and an outbox row ("send confirmation for order X") are written in the same transaction; the relay publishes to BullMQ. Avoids losing emails if Redis is down at commit time. Payment completes immediately; email is async.
3. **Email retries**: exponential backoff, max attempts, then kept as failed and re-drivable. Notification status stored in DB → retries never send duplicates.
4. **Expiry**: a BullMQ **repeatable job every ~15s** marks `PENDING` orders past `expires_at` as `EXPIRED`, releases stock and coupon, increments abandoned count. Runs once across all workers; survives restarts because `expires_at` is in the DB. The payment endpoint also checks `expires_at`, so the sweep delay never allows a late payment.
5. Refunds go through the same outbox/queue path.
6. Double submit (agreed with Luka): the frontend disables the button while the request runs and shows a toast on success; the server is protected by the atomic conditional transitions (second "Pay" → order no longer `PENDING` → rejected). No idempotency keys/columns – documented as a production improvement (`Idempotency-Key` header, passed to the real payment provider).

Local vs production (for the docs): locally real Postgres/Redis/Mailpit via Docker Compose, fake payment provider, logs + Bull Board. In production: managed Postgres/Redis, multiple API and worker instances behind a load balancer, real payment provider with webhooks, real email provider (SES/SendGrid), metrics/alerts/tracing, secrets management, CI/CD.

## Tech stack (agreed)

- pnpm monorepo with three clearly separated parts plus shared types (Luka's requirement: backend, frontend and database must stay separate): `backend/` (`@fena/backend`), `frontend/` (`@fena/frontend`), `database/` (everything DB-related), `shared/` (`@fena/shared` – shared types/Zod schemas, consumed as TS source via `exports`).
- Backend: Node 22, TypeScript, **Express 5** (chosen for familiarity/readability), **Zod** validation, **Prisma** (to add), **BullMQ** + Redis (to add), nodemailer → Mailpit (to add).
- Frontend: React 19, Vite, TanStack Query, React Router, Tailwind v4. Vite proxies `/api` → `http://localhost:3000`.
- Tests: Vitest + Supertest; integration tests against a real Postgres.
- Infra: root `docker-compose.yml` with postgres:16 (mounts `database/init` → creates `fena` + `fena_test` DBs), redis:7, mailpit.

## Code structure and conventions

```
database/
  init/            SQL run by the Postgres container on first start (creates fena_test)
  seed-data/       customers.json, products.json
  prisma/schema.prisma, prisma/migrations/   Prisma schema + SQL migrations
  prisma.config.ts  schema/migrations/seed paths, DATABASE_URL (loads root .env)
  src/client.ts     createPrismaClient(url); src/seed.ts (create-if-missing); src/generated/ (gitignored)
  Dockerfile        image for the one-shot `migrate` compose service (migrate deploy + seed)
shared/src/        types/constants used by backend and frontend
frontend/src/      React app (pages/, lib/api.ts)
backend/
  src/
    server.ts        API entrypoint (listen + graceful shutdown)
    worker.ts        worker entrypoint
    app.ts           createApp() – used by server and tests
    config.ts        env parsed with Zod (fail fast)
    routes/          URL → controller only
    controllers/     validate input (Zod), call service, map to HTTP response
    services/        all business logic; never import express or use req/res
      pricing.service.ts  order.service.ts  payment.service.ts  refund.service.ts
    jobs/            queues.ts, outbox-relay.ts, expire-orders.job.ts, send-email.job.ts, process-refund.job.ts
    providers/       payment.provider.ts (fake), email.provider.ts (SMTP + failure injection)
    middleware/      validate.ts, error-handler.ts
    errors/          domain errors (e.g. CouponNotApplicableError → 422), mapped in error-handler
  tests/
```

- Routes → controllers → services. Thin controllers. Services are reused by the worker and tested directly.
- Prisma used directly in services (no repository layer – deliberate, documented).
- Money: integers in minor units only, never floats for stored amounts.
- Errors: consistent JSON shape `{ error: { code, message } }`.
- **Frontend is mobile-first (Luka's rule, 8 Dec).** Every page and component is written for mobile first: unprefixed Tailwind classes are the mobile layout. Desktop starts at **1024px** and is added only with the `lg:` prefix (Tailwind's `lg` = 1024px). No `sm:`/`md:` layout switches; one breakpoint keeps the two layouts from the design (390px mobile, 1280px desktop) easy to reason about.

## Current status

- [x] Requirements analysed, flow, statuses, pricing, coupons, stock and architecture agreed
- [x] Seed data created (`customers.json`, `products.json`)
- [x] GitHub repo created: `fena-test-task`
- [x] Monorepo skeleton (root package.json + pnpm-workspace, tsconfig.base, .gitignore, .nvmrc, .env.example, docker-compose; backend with Express app/server/worker/config/error-handler + health test; frontend with Vite/React/Tailwind/Router/Query; shared package). Restructured from apps/packages into `backend/`, `frontend/`, `database/`, `shared/` at Luka's request. Notes: pnpm 10 pinned via `packageManager`; Node 22.12's bundled corepack fails signature check → install pnpm with `npm i -g pnpm@10`. API runs TS via `tsx` (dev and start) and typechecks with `tsc --noEmit` (TypeScript 7), so `@fena/shared` can stay TS source. `.env` lives in repo root and is loaded by `config.ts` via `process.loadEnvFile`.
- [x] Prisma 7.10.1 set up in `database/` as workspace package `@fena/database` (prisma.config.ts, client via `@prisma/adapter-pg`, idempotent seed, `migrate` one-shot service in docker-compose). Backend creates the client in `backend/src/db.ts`. Decided: Prisma migrations, not a single schema.sql.
- [x] Schema final and `init` migration created (`database/prisma/migrations/*_init`). Agreed: negative stock = unlimited backorder, refund fields on Order, VAT in basis points, no idempotency columns, camelCase names. Verified: `pnpm infra:up` (`docker compose up -d --build`) builds the migrate image, applies migrations, seeds 6 customers / 9 coupons / 10 products; re-running adds no duplicates. Docker Postgres is on **host port 5433** (Luka has a local Postgres on 5432). Always use `--build` – otherwise Docker reuses an old migrate image without new migrations.
- [x] API endpoint list agreed (identity via `X-Customer-Email` header; `/me`, `/products`, `/orders/quote`, `/orders`, `/orders/:id`, `/orders/:id/payments`, `/orders/:id/refund`; server returns `actions`)
- [x] Seed script (`database/src/seed.ts`, create-if-missing; not yet run – needs the init migration)
- [x] Spec written with the `to-spec` skill: `docs/specs/pricing-and-quote.md` (branch `feature/pricing-and-quote`)
- [x] Pricing service (pure, integer half-up rounding) + 11 unit tests incl. worked example and rounding
- [x] `POST /api/orders/quote` (read-only) + `requireCustomer` middleware (`X-Customer-Email` header) + domain errors + shared Zod contract (`shared/src/orders.ts`) + 24 HTTP integration tests against `fena_test` (global setup runs `migrate deploy`; `resetDatabase()` truncates + re-seeds per file; `seedDatabase()` exported from `@fena/database`)
- [x] Spec for the next task agreed via grilling: `docs/specs/order-creation.md` + glossary `docs/glossary.md` (branch `feature/order-creation`). Decisions: `/me` (usable coupons, no counters) and `/products` (availability `IN_STOCK`/`BACKORDER`/`OUT_OF_STOCK`/`NOT_AVAILABLE_IN_REGION`, `stockLeft` 1–5) in scope; order re-priced at creation, no price-change check; conflicts → 422 with quote codes; several pending orders allowed; stored status shown, `PAY` hidden past `expiresAt`; cart cleared after order + frontend "Order again"; list = 50 newest, no pagination; details include `paymentAttempts`, `serverTime`, server `actions`; other customer's order → 404; order numbers from `#1`; no schema change.
- [x] Orders API (branch `feature/order-creation`, tickets in `.scratch/order-creation/issues/`, gitignored): `GET /api/me`, `GET /api/products`, `POST /api/orders` (quote pre-check + one transaction: conditional stock updates sorted by product id → order + snapshot → conditional coupon reservation), `GET /api/orders` (50 newest), `GET /api/orders/:id` (`ORDER_NOT_FOUND` for other customers). All in `order.service.ts` (`placeOrder`, `getOrder`, `listOrders`, `actionsFor`, `toOrderDetails`), `catalog.service.ts`, `customer.service.ts`. 99 tests incl. race tests and deterministic row-lock tests for in-transaction conflicts. Code review fixes: Prisma P2028/P2034 → 503 TRY_AGAIN, coupon used up mid-placement → COUPON_EXPIRED, locale-free lock order, no `stockLeft` for backorder products. Code is written **without comments** (Luka's rule, 7 Dec); flat `services/` structure kept.
- [x] Payments + expiry logic (branch `feature/payments`, spec `docs/specs/payments-and-expiry.md`, tickets `.scratch/payments/issues/`): `POST /api/orders/:id/payments` `{ outcome: SUCCESS | FAILURE }` → `payment.service.ts` locks the order (`SELECT … FOR UPDATE`, deadline by DB `now()`), calls `FakePaymentProvider` (`providers/payment.provider.ts`, swappable via `vi.spyOn`) inside the transaction, writes attempt; success also PAID/CONFIRMED, coupon `expired = true`, completed +1, `OutboxEvent ORDER_PAID` + `Notification ORDER_CONFIRMATION`. Failed payment = `201` + details. `ORDER_EXPIRED` / `ORDER_NOT_PAYABLE` (422) without calling the provider. `expiry.service.ts` `expireOverdueOrders()` (batch 100, one tx per order, claims with `FOR UPDATE SKIP LOCKED` so an order being paid is skipped, stock back in `compareProductIds` order, coupon released, abandoned +1) – not scheduled yet. `PAYMENT_WINDOW_MINUTES` in config (default 10; pinned to 10 in `vitest.config.ts`). `paidAt` and deadline checks use DB `now()`. 123 tests; code review done (7 findings: 5 fixed, 2 documented). `confirmationEmail` in order details. Global lock order: order → products → coupon → customer. Agreed for later: email = HTML summary + PDF "DEMO INVOICE" (`pdfkit`), UI success screen only says details will be emailed; double click also disabled in UI.
- [x] Worker (branch `feature/worker`, spec `docs/specs/worker-and-emails.md`, tickets `.scratch/worker/issues/`): `bullmq` + `ioredis`; `jobs/queues.ts` (queues `maintenance` + `emails`, prefix `QUEUE_PREFIX`, schedulers `expire-orders` 15 s / `relay-outbox` 2 s via `upsertJobScheduler`, `enqueueOrderConfirmation` 5 attempts + exponential backoff `EMAIL_RETRY_BASE_DELAY_MS`); `jobs/outbox-relay.ts` (SKIP LOCKED, per-event publish, `jobId` = event id); `jobs/send-email.job.ts` (skip if SENT, whole job in try/catch, SMTP 5xx → FAILED + `UnrecoverableError`, last attempt → FAILED); `providers/email.provider.ts` (nodemailer → Mailpit, `EMAIL_FAILURE_RATE`, timeouts); `services/confirmation-email.ts` (HTML + `pdfkit` DEMO INVOICE, wrapping rows, page breaks); `jobs/redrive-emails.ts` + `pnpm redrive:emails` (FAILED and PENDING > 15 min); Bull Board on `127.0.0.1:3001/queues` (`WORKER_DASHBOARD_PORT`). Tests pin `PAYMENT_WINDOW_MINUTES`, `QUEUE_PREFIX=fena-test`, `EMAIL_RETRY_BASE_DELAY_MS=20`, `EMAIL_FAILURE_RATE=0`. 157 tests incl. end-to-end with Redis + BullMQ + Mailpit. Code review: 10 findings, all fixed or documented (BullMQ 6 does not crash on unhandled `error` events, listeners added for named logs).
- [x] Refunds spec agreed (branch `feature/refunds`, spec `docs/specs/refunds.md`, tickets `.scratch/refunds/issues/`): `POST /api/orders/:id/refund` → `202`, `PAID → REFUND_PENDING` + `REFUND_REQUESTED` outbox (422 `ORDER_NOT_REFUNDABLE`); `refunds` queue, job locks order, calls `provider.refund` inside the tx (same pattern as payment), then `REFUNDED`, stock back, completed −1, coupon stays used, `ORDER_REFUNDED` outbox (new enum value, migration) + `REFUND_CONFIRMATION` notification → HTML refund email (no PDF); `REFUND_FAILURE_RATE` + 5 retries, exhausted → stays `REFUND_PENDING`, `pnpm redrive:refunds`; `redrive:emails` also covers refund emails; no refund time limit; order details get `refundRequestedAt`, `refundedAt`, `refundEmail`.
- [x] Refunds implementation (branch `feature/refunds`, tickets 01–07 done): `refund.service.ts` (`requestRefund`, `processRefund`), `PaymentProvider.refund` + `TemporaryPaymentProviderError` (`FakePaymentProvider(refundFailureRate)`), migration `add_order_refunded_event`, `refunds` queue + `jobs/refund.worker.ts`, email job generalised (`sendEmailNotification` + `sendOrderConfirmation` / `sendRefundConfirmation`, `services/refund-email.ts`, shared `renderOrderLinesHtml`), `redriveFailedEmails` (both types) + `jobs/redrive-refunds.ts` / `pnpm redrive:refunds`. Shared `ConfirmationEmailInfo` renamed `EmailNotificationInfo`. Tests pin `REFUND_FAILURE_RATE=0`, `REFUND_RETRY_BASE_DELAY_MS=20`. 187 tests (mutation check: concurrent refund test fails without `FOR UPDATE`). Code review: 6 nits – fixed: no refund without a SUCCEEDED charge (`NoChargeToRefundError` → `UnrecoverableError`), coupon printed once in the refund email (`couponHtml`), redrive batch 100; documented: tx-timeout double refund (same trade-off as payment), redrive duplicate jobs harmless, refund email may arrive before the confirmation.
- [x] Frontend spec agreed via grilling against the Claude Design canvas "Fena Orders" (`https://claude.ai/artifact/V5PqXRCVUpjvodbC6SbAg2`) – branch `feature/frontend`, spec `docs/specs/frontend.md`, glossary updated. Decisions: hard-coded list of all 6 demo customers; `serverTime` added to `GET /api/orders`; refund only from order details (list shows "Pay now · mm:ss" or "View"); `INSUFFICIENT_STOCK` / `PRODUCT_NOT_AVAILABLE_IN_REGION` get `details.productId` → error under the cart line; "Order again" on every non-pending order, replaces the cart, no coupon; one cart per customer email in localStorage; routes `/`, `/products`, `/cart`, `/orders`, `/orders/:id`, `/orders/:id/pay`; refund polling 2 s → after 60 s "taking longer" + 10 s; countdown 0 → expired panel at once ("will be released") + one refetch; quantity stepper capped at `stockLeft`; cart shows unit price excl. VAT (1p rounding note for README); no new runtime libs except `react-toastify` (Luka's request during ticket 03, wrapped by `useToast()`); `<dialog>`, `<details>` menu native; tests = Vitest for pure frontend modules + one Playwright e2e (`pnpm test:e2e`, `fena_test`, API :3100, web :5174). **Mobile-first, desktop only via `lg:` (1024px)** – rule in conventions.
- [x] Frontend ticket 01 – app foundation: Tailwind theme (semantic `accent`/`danger`/`focus` names over Tailwind's indigo/red/slate), Inter, routes + `RequireCustomer` guard, `lib/session.ts` (email in localStorage, `useSyncExternalStore`), `lib/api.ts` (header, `ApiError` with `details`, `CUSTOMER_NOT_FOUND` clears session, `NETWORK_ERROR`), `lib/format.ts` + 9 tests, components `Button` (variants, loading), `Toast` (provider + `useToast`), `States` (skeleton, error/busy, empty), `Header`, `Layout`, placeholder pages. Vitest in frontend (part of `pnpm test`), Vite proxy/port from `API_PROXY_TARGET` / `WEB_PORT`. Queries don't retry 4xx. Lesson: never combine two Tailwind classes for the same property (e.g. `hidden` + `inline-flex`, two `disabled:bg-*`) – the CSS order decides, not the class order.
- [x] Frontend ticket 02 – "Who's shopping?" and session: `api/` folder for TanStack Query hooks (`api/me.ts`: `useMe` keyed by email, `fetchMe` checks an email before it is remembered, `useChangeCustomer` clears email + query cache); `lib/demo-customers.ts` (+ test that it matches `customers.json`); ShopAs form validates with shared `customerEmailSchema` (message after blur/submit, "Checking…", server message under the field, demo list open by default on desktop only); header shows "Shopping as … · Not you? Change" on desktop and a `<details>` menu (closes on route change) on mobile.
- [x] Frontend ticket 03 – catalog and cart: `lib/cart.ts` (pure: add merges + clamps, setQuantity 1…limit, remove, emptyCart, `quantityLimit` = `stockLeft` ?? 100), `lib/cart-store.ts` (`fena.cart.<email>`, `useCart()` via `useSyncExternalStore` with a cached snapshot, testable `loadCart`/`saveCart` over any Storage), `lib/availability.ts` (badge label/tone, `isOrderable`), `api/products.ts`, components `Badge`, `QuantityStepper`, `ProductCard` (monogram tile, category icon, null category = "General"), catalog page (VAT note, coupon chips, skeleton, error), header cart count = number of lines. Toasts switched to `react-toastify` 11 (`components/Toast.tsx` keeps the `ToastProvider` / `useToast({ message, tone, action })` API; top-right on desktop, bottom-center on mobile; themed via `--toastify-*` vars in `index.css`, hex values because Tailwind v4 only emits used colour vars). Adding past the limit → error toast. `Skeleton` is now a `span` without default display/radius (callers set them).
- [x] Frontend ticket 04 – cart review: `api/quote.ts` (`useQuote(request)`: 300 ms debounce on the JSON request, `keepPreviousData`, `isUpdating` = debounce pending or fetching), `lib/cart.ts` + `toQuoteRequest`, `unknownProductIds`; `lib/use-debounced-value.ts`; shared `QuoteRequestInput` (`z.input`, couponCode optional – the frontend sends the input shape); components `ProductTile` (monogram/tile shared with `ProductCard`), `CartLine` (unit price excl. VAT, stepper, Remove, net/discount/VAT/line total; "–" when no quote), `PriceSummary` (skeleton + "Updating prices…"); `CartPage`: catalog gives names/limits, quote gives money; products missing from the catalog dropped with a toast (no backend change: `PRODUCT_NOT_FOUND` has no productId); quote errors shown as one alert in the summary until tickets 05/06; "Place order" not wired yet; mobile sticky bottom bar with total + Place order. Verified Aoife Oak + Headphones = €1,154.96, with HOME15 = €1,035.22.
- [x] Frontend ticket 05 – coupon in the cart: `lib/cart.ts` `applyCoupon` (trim + upper case, replaces), `removeCoupon` (+4 tests); `components/CouponPanel.tsx` (field + Apply, chips from `/me` minus the applied one, applied state with Remove, "Applying X…" only while a quote runs, error under the field with the refused code kept in the input); `CartPage`: quote error `COUPON_*` → message saved in state, coupon removed from the cart, quote reruns; a coupon found in `/me` shows as applied at once (so a stock error doesn't leave it "applying"). Verified: HOME15 → €1,035.22, TECH20 expired, XYZ not found, furniture only after removing the table, Conor WELCOME10 → HOME15 replace, Remove, reload keeps coupon. `COUPON_IN_USE` not yet clicked through (needs ticket 06).
- [x] Frontend ticket 06 – place order and line problems. Backend: `InsufficientStockError(productId, name, available)` / `ProductNotAvailableInRegionError(productId, name)` → `details: { productId }` (quote and in-transaction conflict); assertions added to quote + concurrent-orders tests. Frontend: `lib/cart-problems.ts` (`lineProblemProductId`, `isCouponProblem` + 3 tests), `api/orders.ts` (`useOrder`, `usePlaceOrder` → sets order cache, invalidates orders/products/me), `CartLine` `problem` (red border + alert), `PriceSummary` `unavailable` (dashes instead of endless skeleton), `CartPage`: problem = quote error ?? place error (place error reset on cart change or a new quote), place error → quote refetch, TRY_AGAIN → busy toast, success → navigate to `/orders/:id/pay`, empty cart, toast "Order #N placed"; `PayPage` minimal (number + total) until 07. Verified on a separate API :3100 + web :5174 against `fena_test` (dev DB untouched): Aoife #1 €1,035.22 (double click = 1 order), HOME15 then `COUPON_IN_USE`, last Monitor sold to Oliver via API → Harry sees the error under the Monitor line, Remove re-enables Place order.
- [x] Frontend ticket 07 – payment screen: `lib/time-left.ts` (`secondsLeft` from expiresAt − serverTime − local elapsed, `urgencyOf` <2:00 warning / <0:30 critical, `formatCountdown`; 5 tests) + `lib/use-time-left.ts` (1 s tick, `receivedAt` = query `dataUpdatedAt`); `lib/status.ts` payment status → badge (test; reused by 08); `lib/cart.ts` `replaceWithOrder` (+ test) and `lib/use-order-again.ts` (replace cart, toast, `/cart`) – Order again already works from the expired panel; `api/orders.ts` `usePay` (sets order cache, invalidates orders + me; error → refetch order); components `Countdown`, `PaymentHistory`, `OrderSummaryCard` (uses `PriceSummary` children slot), `ResultPanel`; `ProductThumb` `size`. `PayPage` views: pay / success (only after this tab's own successful payment) / already paid (paid, refund statuses or `ORDER_NOT_PAYABLE`) / expired (`EXPIRED`, countdown 0 → one refetch, or `ORDER_EXPIRED`); latest FAILED attempt shows the failure alert. **`Button` now has `size` (`md` | `lg`)** – size classes moved out of the base so callers never pass `min-h-*`/`px-*`/`text-*` (also fixed `link` variant clash). Verified on API :3100 with `PAYMENT_WINDOW_MINUTES=3` against `fena_test`: Oliver £205.19 failed → success panel, reload → already paid; Aoife countdown normal → amber 01:52 → red 00:27 → expired panel with exactly one refetch → Order again fills the cart.
- [x] Re-check of tickets 01–07 against their criteria (9 Dec): fixed – 06 backend count did not grow → 2 new place-order tests (`details.productId` for stock and region from `POST /api/orders`, 187 → 189); 07 payment history now also shown under the success panel (`PaymentHistory` `separated`); stored `EXPIRED` pay page verified; ticket notes corrected (01 react-toastify note, 05 duplicate text).
- [x] Frontend ticket 08 – my orders. Backend: `GET /api/orders` returns `serverTime` (app clock, like details) + shared `OrdersListResponse.serverTime`; test "includes the server time" + empty-list shape updated (190 backend tests). Frontend: `useOrders` (`["orders", email]`, refetch on focus), `components/OrderAction.tsx` (own `useTimeLeft` per row: "Pay now · mm:ss" when `PAY` and time left, else "View"), `OrdersPage` (cards on mobile, table `lg:`; empty state; skeleton). Verified on API :3100 with `PAYMENT_WINDOW_MINUTES=1`: Pay now counts to 0 → View, expiry sweep → "Expired – not paid", Refund in progress / Paid badges, Siobhan empty state, mobile cards.
- [x] Frontend ticket 09 – order details and Order again: `lib/timeline.ts` (`buildTimeline`: placed, each attempt – failed with reason / "Paid" with amount (no separate "Payment succeeded" step), expired at `expiresAt`, refund requested, refunded or "Pending"; 4 tests), `lib/status.ts` `paymentStatusText` / `orderStatusText` (+ test), `lib/format.ts` `formatCountry`; components `Timeline`, `OrderNotFound` (shared with `PayPage`), `PriceSummary` `heading` (null hides) + `totalLabel`; `OrderDetailsPage`: header with both statuses, "Pay now · mm:ss" (server `PAY` + time left) or "Order again" (not PENDING), items table `lg:` / cards on mobile, coupon/currency/country/VAT, "Total paid" once paid, timeline; `ORDER_NOT_FOUND` (unknown id or another customer's order) → not-found panel. Verified on API :3100 (`PAYMENT_WINDOW_MINUTES=1`, `processRefund` + `expireOverdueOrders` run directly): paid, refund pending, refunded, expired, pending, not found; Order again on the expired order after the Monitor was sold → stock problem under the Monitor line.
- [x] Frontend ticket 10 – refund: `lib/refund-progress.ts` (poll 2 s, after 60 s 10 s + "taking longer", measured as `serverTime − refundRequestedAt`; 3 tests), `useOrder` `refetchInterval` only while `REFUND_PENDING` (stops by itself), `useRequestRefund` (202 → order cache, invalidates list; error → refetch), `components/ConfirmDialog.tsx` (native `<dialog>` `showModal`, Esc/Cancel close without a request, focus returns to the opener, buttons disabled while busy, Cancel first in DOM so it gets initial focus). `OrderDetailsPage`: "Request refund" (`dangerOutline`) when server returns `REQUEST_REFUND`, dialog "Refund £X for order #N?" + coupon sentence, toast "Refund requested", processing / taking-longer status, "Refunded on … · £X returned", `ORDER_NOT_REFUNDABLE` → "Order #N cannot be refunded. Nothing was changed.". Verified on API :3100 against `fena_test` without the worker: 5 requests in 10 s, "taking longer" after 60 s with 10 s polling, `processRefund` run directly → Refunded without reload and polling stopped; refund already requested from another tab → inline rejection; dialog at 390 px with 44 px buttons.
- [x] Frontend ticket 11 – Playwright e2e: new workspace `e2e/` (`@fena/e2e`, `@playwright/test` 1.65.2 pinned, Chromium via `playwright install chromium`), `playwright.config.ts` (loads root `.env`, requires `fena_test`, `webServer`: backend `start` on :3100 with `DATABASE_URL`=test + `PAYMENT_WINDOW_MINUTES=10`, frontend `vite --port 5174 --strictPort --bypass-lock` with `API_PROXY_TARGET`), `global-setup.ts` (prisma migrate deploy + `tsx reset-database.ts` – TRUNCATE + seed, refuses a non-test DB), `tests/main-flow.spec.ts` (role-based locators; header check via the "Main" navigation because the hidden mobile menu repeats "Shopping as"). Root `pnpm test:e2e`; `pnpm test` does not run it (no `test` script in e2e). `.gitignore`: `e2e/test-results/`, `e2e/playwright-report/`. Known noise: backend prints a `pg` DeprecationWarning ("client.query() when the client is already executing") from the Prisma pg adapter – pre-existing, not from this ticket.
- [x] Frontend mutation check (9 Dec): 25 mutations in `frontend/src/lib` (time-left, cart, cart-store, refund-progress, cart-problems, timeline, format, availability), each run against `vitest run` and restored – 24 killed at first; survivor `lineProblemProductId` without the code check → test strengthened (`PRODUCT_NOT_FOUND` with `details.productId` must not map to a line) → 25/25. Script approach: copy file, replace one exact pattern, run, restore; `git diff frontend/src` clean afterwards.
- [x] Frontend screens (email → catalog → cart/create order → payment → my orders → details/refund), responsive – tickets `.scratch/frontend/issues/` 01–11 all done.
- [ ] Integration tests (done: refund flow e2e + double refund request + concurrent refund job, email failure does not affect payment (e2e), payment vs expiry race, double pay, last-item concurrency, expired coupon, category coupon, missing currency price, unknown email)
- [ ] Docs: README sections, architecture diagram (`docs/`), decisions, assumptions, limitations, production readiness, AI usage

Rough schedule: Sat – schema, seed, pricing + tests · Sun – orders API · Mon – payments, expiry, worker, outbox · Tue – refunds + frontend · Wed – frontend, integration tests · Thu – docs, diagram, review · Fri 11 Dec – buffer and submission.

## Assumptions to record in the README

- Seed data created by us (confirmed by Fena).
- Customer identifies by email (no auth); "My orders" filtered by email.
- Order exists before payment; 10-minute window; failed attempts can be retried within it.
- Stock and coupon reserved at order creation; released on expiry; stock released on refund.
- Coupons single-use, one per order, per-customer lookup, category coupons require a matching line.
- Discount before VAT; per-line half-up rounding; standard VAT GB 20% / IE 23%; catalog shows VAT-inclusive prices.
- Products without a price in the customer's currency are not orderable.
- Counters: completed on paid (−1 on refund), abandoned on expiry; no blocking rules.
- Refund is full only and asynchronous; coupon stays consumed after refund.
