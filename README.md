# Fena – Orders Module

The Orders module for an existing e-commerce project: order creation with coupons and VAT, simulated payments with a 10-minute window that expires on its own, confirmation emails that never delay or break a payment, asynchronous full refunds, and order management – as a React app, a stateless API and a separate background worker.

**What to look at first**

- **Correct under concurrency:** every invariant (last item in stock, a coupon in one order, payment vs. expiry) is a PostgreSQL transaction with conditional updates or row locks – proven by tests that fail when the lock or condition is removed.
- **Work that does not depend on the browser:** expiry, emails and refunds run in a worker through Redis + BullMQ; a **transactional outbox** means a payment never waits for an email and no email is lost if Redis or the worker is down.
- **Tests that test:** 190 backend tests against a real database, 46 frontend tests, one Playwright end-to-end flow, and **mutation checks** showing the tests catch deliberately introduced bugs.

## Contents

[Quick start](#quick-start) · [Demo walkthrough](#demo-walkthrough) · [Requirements coverage](#requirements-coverage) · [Architecture](#architecture) · [Technology choices](#technology-choices) · [Key technical decisions](#key-technical-decisions) · [Business assumptions](#business-assumptions) · [Testing](#testing) · [Limitations](#limitations) · [Production readiness](#production-readiness) · [AI-assisted development](#ai-assisted-development) · [Reference](#reference)

More detail in [`docs/`](docs/): [architecture](docs/architecture.md) · [all technical decisions](docs/decisions.md) · [all business assumptions](docs/business-assumptions.md) · [testing](docs/testing.md) · [limitations and production](docs/limitations-and-production.md) · [feature specs](docs/specs/) · [glossary](docs/glossary.md)

## Quick start

Requirements: Node 22.12+ (`.nvmrc`), pnpm 10 (`npm i -g pnpm@10`), Docker Desktop running. **Run every command from the repository root.**

```bash
cp .env.example .env
pnpm install
pnpm infra:up        # PostgreSQL, Redis, Mailpit + migrations and demo data
pnpm dev             # API http://localhost:3000 + web app http://localhost:5173
pnpm dev:worker      # second terminal: expiry, emails, refunds · Bull Board http://localhost:3001/queues
```

Emails arrive in Mailpit at http://localhost:8025. Tests: `pnpm test` (backend + frontend), `pnpm test:e2e` (browser; see [Testing](#testing)), `pnpm typecheck`.

## Demo walkthrough

Open http://localhost:5173 with the API and the worker running:

1. **Who's shopping?** – pick **Aoife** under "Demo customers" (no password; the list is a reviewer convenience).
2. **Catalog** – EUR prices including Irish VAT (23 %); the Monitor shows "Only 1 left", the Keyboard "Out of stock", the Bookshelf "Not available in your region". Add **Oak Dining Table** and **Noise-Cancelling Headphones**.
3. **Cart** – click the `HOME15` chip: the discount applies to the table only and the total is **€1,035.22** ([worked example](#reference)). Try `TECH20` (expired) to see the server's message.
4. **Place order** → payment page with a countdown. **Simulate failed payment** (retry allowed), then **Simulate successful payment**.
5. **Mailpit** – the confirmation with a PDF "DEMO INVOICE" arrives a few seconds later; the payment did not wait for it.
6. **My orders → View → Request refund** – the page shows "Refund in progress" and turns "Refunded" by itself; the refund email arrives.
7. **Order again** fills the cart with the same products (without the coupon).

Also worth trying: the **last Monitor** from two browser windows (Oliver and Harry – only one order succeeds); **expiry without a browser** (place an order, close the tab; set `PAYMENT_WINDOW_MINUTES=1` and restart API and worker to avoid waiting); the **outbox** (stop the worker, pay, start the worker – the email still arrives); **retries** with `EMAIL_FAILURE_RATE=0.5` / `REFUND_FAILURE_RATE=0.5` and Bull Board; the **mobile layout** at 390 px.

## Requirements coverage

| Requirement from the brief | How it is implemented | Proven by |
|---|---|---|
| **Order creation** – products and quantities, known email required, eligible coupon, GB/IE only, VAT of the delivery country, review of products, discounts, taxes and total | Customer identified by email; server-side pricing (pure functions) behind a read-only quote; "Place order" re-prices and, in one transaction, reserves stock and the coupon and snapshots prices | `pricing.test.ts` (worked example, rounding), `quote.http.test.ts`, `place-order.http.test.ts`, `concurrent-orders.http.test.ts` (last item, one coupon in one order) |
| **Payments** – simulated success and failure | Payment locks the order, checks status and deadline on the database clock, records every attempt; a failure keeps the order payable | `payments.http.test.ts` (retry after decline, double click → one charge) |
| **Expiry after 10 minutes, independent of the browser** | Worker sweep every 15 s releases stock and coupon; the payment itself refuses a late payment | `expiry.test.ts`, `payment-vs-expiry.test.ts` (payment and sweep at the same moment) |
| **Confirmation email** – must not delay payment, failures must not affect it, temporary failures retried without losing notifications | Transactional outbox → relay → BullMQ email job with 5 retries and backoff; status stored per notification; re-drive script | `outbox-relay.test.ts`, `send-confirmation.test.ts`, `email-end-to-end.test.ts` (email fails twice → exactly one email, order stays paid) |
| **Full refund**, simulated | `PAID → REFUND_PENDING` (202), worker refunds through the provider, stock returned, refund email | `refunds.http.test.ts`, `process-refund.test.ts` (two workers refund once), `refund-end-to-end.test.ts` |
| **Order management** – list, details, statuses, available actions | List and details with both statuses, a timeline and the actions the server allows (`PAY`, `REQUEST_REFUND`) | `order-list.http.test.ts`, `order-details.http.test.ts`, Playwright main flow |
| **Production-ready architecture** – multiple instances, separate workloads, work independent of requests, concurrent customers, restarts and failures, growth | Stateless API, separate worker, PostgreSQL as the only state, Redis only for queues – see [Architecture](#architecture) | Concurrency and failure tests above; [docs/architecture.md](docs/architecture.md) |
| **Consistent experience on any device** | Mobile-first React app (one breakpoint at 1024 px), loading, empty and error states | Manual checks at 390 px and 1280 px; frontend unit tests |

## Architecture

![Production architecture](docs/architecture.svg)

- **API** (Express, stateless, N instances) validates input and runs the business services; every invariant – stock, coupon, status transitions, the payment deadline – is a transaction in **PostgreSQL**, the single source of truth.
- **Worker** (same codebase, separate process, N instances) runs everything that must not depend on a request: the **expiry sweep** (15 s), the **outbox relay** (2 s), **emails** and **refunds**, through **Redis + BullMQ** (retries with backoff, schedulers, Bull Board).
- **Simulated locally:** the payment provider (a fake behind an interface) and the email provider (Mailpit). **Production only:** load balancer, CDN, managed PostgreSQL and Redis, real providers with webhooks, observability.

What runs where, the five main flows, several instances, restarts and failures: **[docs/architecture.md](docs/architecture.md)**.

## Technology choices

| Choice | Why |
|---|---|
| **PostgreSQL** | Transactions, row locks, `SKIP LOCKED` and conditional updates are the core of correctness here; orders, items and coupons are relational data |
| **Prisma 7** | Typed queries and plain, reviewable SQL migrations; raw SQL (`FOR UPDATE`) where locking needs it |
| **Express 5 + Zod** | Minimal and familiar; Express 5 forwards async errors; Zod validates requests and environment, and the same schemas are shared with the frontend |
| **Redis + BullMQ** | Retries with backoff, schedules that run once across many workers, failed-job retention and a dashboard, without building them ourselves |
| **React 19 + Vite + TanStack Query** | Query covers caching, refetch on focus, polling (refund progress) and request states; the UI stays thin because the server owns the rules |
| **Tailwind CSS v4** | Mobile-first utilities with one breakpoint; no UI kit (one small library for toasts) |
| **Vitest + Supertest + Playwright** | One test runner for backend and frontend, HTTP tests against a real database, one real-browser flow |
| **Mailpit** | A local SMTP server with a web UI, so the real email path runs without sending anything |
| **pnpm monorepo** with a `shared` package | One API contract for backend and frontend, so they cannot drift apart |

## Key technical decisions

The ten decisions that shape the system. All 46, each with its reason and trade-off: [docs/decisions.md](docs/decisions.md).

| Decision | Why | Trade-off |
|---|---|---|
| **PostgreSQL is the single source of truth; every change is a conditional update** (`PENDING → PAID` only if still `PENDING` and before the deadline; stock only if `inStock >= qty`; coupon only if not reserved) | Correct across many API instances without application locks; prevents overselling and double use | Part of the logic lives in SQL conditions, so it is tested against a real database |
| **"Place order" = quote as pre-check + one transaction as the authority**, stock rows locked in product-id order; one global lock order (order → products → coupon → customer) | Review and order use the same pricing code; concurrent orders wait on the row lock and re-check; no deadlocks | Busy-database errors return `503 TRY_AGAIN` – the customer retries |
| **Payment = lock, check, charge, record in one transaction**, deadline compared with the database clock | Whoever locks first decides; a second "Pay" or the expiry sweep waits and then sees the new status; no one is charged for an order that could not be paid | A provider call inside a transaction – fine with the instant fake; a real provider becomes asynchronous with webhooks and idempotency keys |
| **Transactional outbox** for emails and refunds | `PAID` and "send confirmation" commit together: the payment never waits for email, and nothing is lost if Redis or the worker is down | Extra table and relay; delivery is at-least-once |
| **Separate worker process with Redis + BullMQ** | Background work independent of requests and browsers; API and workers scale separately; retries, schedules and a dashboard out of the box | Two processes and one more piece of infrastructure to run |
| **Expiry as a repeatable sweep** (15 s, `FOR UPDATE SKIP LOCKED`) **+ deadline check in the payment** | Works with no customer activity, survives restarts, runs once across all workers, skips an order being paid | An order can show `PENDING` for a few seconds after its deadline (payment is already refused) |
| **At-least-once email with status in the database**: temporary failures retried 5× with backoff, permanent (SMTP 5xx) failed at once, re-drive script | A confirmation is never lost and never changes the order; support can re-send | A crash between "sent" and "marked sent" can send one duplicate |
| **Asynchronous, idempotent refund** (`REFUND_PENDING` → worker → `REFUNDED`) | Mirrors real providers; a redelivered job or two workers refund once (proven by a test that fails without the lock) | The UI shows an intermediate status and polls it |
| **Money only on the server**: integer minor units, discount before VAT, per-line half-up rounding, price snapshot on the order | One implementation of the rules; the UI cannot show a total that differs from what is charged | One extra request per cart change |
| **The server decides what the UI may do**: `actions` per order and `serverTime` for countdowns | Business rules stay in one place; a wrong device clock cannot show time the server will not accept | The UI cannot offer an action the server does not return |

## Business assumptions

Rules that were unclear in the brief and how they were decided. The full list (48 rules): [docs/business-assumptions.md](docs/business-assumptions.md).

- **Identity:** the customer identifies with an email before browsing (no password); an unknown email is rejected. Prices depend on the customer: currency = `orderCurrency`, VAT = `deliveryCountry` (a GB customer may pay in EUR).
- **VAT and rounding:** standard VAT GB 20 %, IE 23 % on all products; **discount before VAT**; discount and VAT rounded per line, half-up; totals are sums of rounded lines. The catalog shows VAT-inclusive prices, the review shows the breakdown.
- **Availability:** a product without a price in the customer's currency cannot be ordered; out-of-stock products only if `allowSellingWhenOutOfStock` (then unlimited backorders).
- **Coupons:** one per order, looked up among the customer's own coupons; a category coupon needs a matching line; single-use – reserved when the order is placed, released on expiry, used up on payment, **not returned after a refund**.
- **Order lifecycle:** the order exists before payment and reserves stock and coupon for **10 minutes**; a failed payment can be retried within the window; then `EXPIRED` and everything is released. Several unpaid orders per customer are allowed.
- **Statuses:** payment `PENDING → PAID | EXPIRED`, `PAID → REFUND_PENDING → REFUNDED`; order `AWAITING_PAYMENT → CONFIRMED → REFUNDED` or `→ CANCELLED`.
- **Emails:** confirmation (HTML + PDF "DEMO INVOICE", not a legal VAT invoice) only after a successful payment; refund email after a refund.
- **Refunds:** full only, no time limit, requested by the customer from the order details; stock returned.
- **Counters:** paid → completed +1 (−1 on refund), expired → abandoned +1, in the same transaction; abandoned orders do not block ordering.
- **Cart:** only in the browser, one per customer email; "Order again" replaces it with an order's products, without the coupon.

## Testing

| Layer | What it proves | Tests |
|---|---|---|
| Pricing (pure) | Worked example, GB/IE VAT, category coupons, half-up rounding, odd prices | backend unit |
| HTTP API + real PostgreSQL | Identity, validation, availability, coupons, placing orders, payments, refunds, lists; every rejection leaves the database unchanged | backend integration |
| Concurrency, held row locks | Last item and one coupon under parallel requests; conflicts detected *inside* the transaction; payment vs. expiry; two workers refund once | backend integration |
| Worker jobs + Redis | Outbox relay, email job, retries, re-drive, schedulers | backend integration |
| End to end with Mailpit | Email fails twice → exactly one email, order stays paid; refund flow with both emails | backend end to end |
| Frontend modules | Cart rules, countdown on the server clock, refund polling, timeline, formatting | 46 frontend unit |
| Browser (Playwright) | Aoife → `HOME15` → €1,035.22 → failed then successful payment → Paid in "My orders" | 1 end to end |

**Mutation checks** – deliberately broken code must fail the tests: in the backend, removing `FOR UPDATE`, the row lock, `SKIP LOCKED` or the `inStock >= qty` / `reservedByOrderId IS NULL` conditions; in the frontend, 25 bugs (countdown on the device clock, thresholds off by one, quantity ignoring stock, one cart for all customers, …) – all caught after one weak test was strengthened.

```bash
pnpm test            # backend (190) + frontend (46); needs `pnpm infra:up`, uses the separate fena_test database
pnpm test:e2e        # Playwright; once: pnpm --filter @fena/e2e exec playwright install chromium
                     # starts its own API :3100 + web :5174 on fena_test – `pnpm dev` stays untouched;
                     # do not run it at the same time as `pnpm test` (both reset fena_test)
```

Every scenario and seam in detail: [docs/testing.md](docs/testing.md).

## Limitations

- **Identity is an email header, not authentication** (out of scope): anyone who knows a customer's email can act as that customer.
- **"Place order" has no server-side idempotency key:** the button is disabled while it runs, but two requests that both arrive create two orders. Payment and refund are protected by their status transitions.
- **The payment provider is called inside the database transaction** – safe with the instant fake, not with a real provider (see Production readiness).
- **At-least-once email:** a crash at exactly the wrong moment can send one duplicate.
- **Expired orders are released within one sweep** (~15 s) after the deadline; payment is refused meanwhile.
- **A refund that failed 5 times waits for support** (`pnpm redrive:refunds`); no automatic alert.
- **No backorder limit, no PDF credit note, demo invoice is not a legal VAT invoice.**
- **Frontend:** cart in one browser only; refund status is polled, not pushed; English UI only.
- **Tests:** the whole suite needs Docker; the browser test covers the main flow only; `pnpm test` and `pnpm test:e2e` share the test database.

All limitations with details: [docs/limitations-and-production.md](docs/limitations-and-production.md).

## Production readiness

**Integrations**
- **Real payment provider, asynchronous:** a payment intent outside the transaction, a signed **webhook** running the same `PENDING → PAID` transition, an **`Idempotency-Key`** on every charge and refund; a late confirmation triggers an automatic refund.
- **Real email provider** (SES / SendGrid / Postmark) with bounce webhooks and the notification id as idempotency key.
- **Idempotency keys** for "Place order" and "Pay"; a price-change check on "Place order"; cursor pagination for long order histories.

**Deployment and operations**
- Several API and worker instances behind a load balancer, autoscaled separately (API on traffic, workers on queue depth); the web app on a CDN.
- Managed PostgreSQL (backups, point-in-time recovery, connection pooling) and managed Redis with persistence.
- CI/CD: typecheck, tests, the Playwright flow on an ephemeral environment, `prisma migrate deploy` before release, a build step instead of `tsx`.
- Secrets from a secret manager; real authentication; rate limiting on order, payment and refund endpoints; Bull Board behind admin SSO.
- Metrics and alerts: failed jobs, outbox events older than a minute, refunds stuck in `REFUND_PENDING`, failed expiries. Re-drive as an admin action instead of a script.

In detail: [docs/limitations-and-production.md](docs/limitations-and-production.md).

## AI-assisted development

Built with **Claude Code** as a pair programmer; I made the business and design decisions, reviewed every change. The working agreement lives in [`CLAUDE.md`](CLAUDE.md): communicate in English, code and docs in English, explain the approach before larger changes, no silent new libraries, report only checks that were actually run, and the developer commits.

**Process:** grilling → spec → tickets → implementation → verification → AI review → mutation check → I commit.

1. **Grilling → spec.** Before each feature the AI interviewed me about unclear rules (one coupon per order? reserve or consume? coupon after a refund? country or currency for VAT?). My answers became the [business assumptions](docs/business-assumptions.md) and **6 specs** in [`docs/specs/`](docs/specs/), plus a [glossary](docs/glossary.md).
2. **Spec → tickets.** Each spec was split into **vertical tickets** (39 in total, kept as local working files): a thin slice through every layer that can be used and tested on its own – e.g. "place order and line problems" = backend error detail + HTTP tests + cart UI. Every ticket has *What to build*, *Blocked by* (so the order of work is explicit), a status and **checkbox acceptance criteria** written as checkable outcomes: named test scenarios, exact values ("Aoife + HOME15 → €1,035.22"), layouts at 390 px and 1280 px, and the docs to update. One ticket = one reviewable change = one commit; at the end of each ticket the AI ticked the criteria and reported the real test output.
3. **Design first** for the UI: a written design brief (flows, every screen state – loading, empty, error, expired – exact copy and constraints) produced a Claude Design canvas with mobile and desktop screens; the frontend spec was then grilled against that design.
4. **Verification after every ticket:** typecheck, tests, build, and a click-through in a real browser against a separate API on the test database.
5. **AI code review** after each backend phase (order creation, payments, worker, refunds – 4 reviews, findings fixed or documented), then **mutation checks**.

**Example interactions** (prompts quoted in short form)

1. **Analysing requirements – the AI asks, I decide.** While grilling the refund spec, the AI asked whether a coupon used on a refunded order should be returned to the customer or stay used. *I decided: it stays used – otherwise a refund would hand out a new discount.* It became user story 11 in [`docs/specs/refunds.md`](docs/specs/refunds.md) and a business assumption, and the refund test checks that the coupon is still used up.
2. **Researching a solution.** *Prompt (summarised):* "The confirmation email must never delay the payment and must not be lost if Redis is down. What are the options?" The AI compared three approaches: publishing to the queue from the API (the email is lost if Redis fails right after the commit), PostgreSQL `LISTEN/NOTIFY` (lost when no worker is listening), and a **transactional outbox** with a polling relay. We chose the outbox and accepted up to 2 s of delay (see [decisions](docs/decisions.md)).
3. **Implementing from a brief.** The UI was designed before any code, from a written design brief. A line from it: *"Neutral palette with one accent colour; status colours must also carry a text label (never colour alone)."* The canvas that came out of it was the source for the frontend spec and its 11 tickets.
4. **Reviewing and validating.** *Prompt:* "How did you write these tests – based on the existing code so they pass, or to really test a feature?" *AI:* the frontend tests were written alongside the code with expected values taken from the spec, but nobody had checked that they fail when the code is wrong. It proposed a mutation check: 25 deliberate bugs, 24 caught at first, and the surviving case revealed a weak test, which was then strengthened.
5. **Identifying and correcting issues.** *Prompt:* "Check tickets 01–07 against their acceptance criteria before you continue." The AI found three criteria it had marked as done that were not met, and fixed them. Later: *"No emails arrive in Mailpit."* Instead of changing code, the AI queried the outbox table (4 unpublished events), found the worker was not running, and starting it delivered all four.

**Guardrails** – [`CLAUDE.md`](CLAUDE.md) holds the definition of done (typecheck and tests pass, real output only, a test for new business behaviour, assumptions recorded, the change explained), the conventions, and rules added after mistakes.

**Ownership:** business rules stayed mine – the AI proposed options and I chose (e.g. no backorder limit, the coupon stays used after a refund, a failed payment keeps the order open).

**What I would not delegate:** business rules, trade-offs, and judging whether a test proves the requirement. The AI was fastest at turning an agreed spec into code, tests and docs, and at finding inconsistencies when asked to check its own work.

## Reference

**Project structure**

```
backend/    REST API (src/server.ts) and background worker (src/worker.ts)
frontend/   React app (pages, components, api hooks, pure lib modules)
database/   Prisma schema, migrations, client and seed (@fena/database)
shared/     API contract: types and Zod schemas shared by backend and frontend
e2e/        Playwright end-to-end test (own workspace)
docs/       Architecture, decisions, assumptions, testing, specs, glossary
```

Stack: pnpm monorepo · Node 22 · TypeScript · Express 5 · Zod · Prisma · PostgreSQL · Redis + BullMQ · nodemailer + pdfkit · React 19 + Vite + TanStack Query + React Router + Tailwind v4 · Vitest + Supertest · Playwright.

**More commands**

```bash
pnpm redrive:emails               # re-queue failed or stuck emails after fixing the cause
pnpm redrive:refunds              # re-queue refunds stuck in REFUND_PENDING for more than 15 minutes
pnpm db:migrate --name <change>   # new SQL migration after editing database/prisma/schema.prisma
pnpm db:deploy                    # apply pending migrations (what the migrate container and CI/CD run)
pnpm db:seed | db:reset | db:studio
```

Settings for demos (in `.env`, then restart the API and the worker): `PAYMENT_WINDOW_MINUTES` (default 10), `EMAIL_FAILURE_RATE` and `REFUND_FAILURE_RATE` (0–1, inject failures to see retries with backoff 5, 10, 20, 40 s).

**Demo customers** (seed data created for this task, confirmed by Fena; no passwords)

| Email | Country / currency | Coupons | Use it to check |
|---|---|---|---|
| `oliver.bennett@example.com` | GB / GBP | `WELCOME10` · `SUMMER25` (expired) | Basic GB flow, expired coupon |
| `aoife.murphy@example.com` | IE / EUR | `HOME15` (furniture) · `TECH20` (expired) | Category coupon, IE VAT, worked example |
| `harry.clarke@example.com` | **GB / EUR** | `TECH20` (electronics) | GB VAT on EUR prices |
| `siobhan.walsh@example.com` | **IE / GBP** | none | IE VAT on GBP prices, no coupon |
| `emily.carter@example.com` | GB / GBP | `COMEBACK5` | 6 abandoned orders; ordering not blocked |
| `conor.byrne@example.com` | IE / EUR | `WELCOME10`, `HOME15`, `TECH20` | Several coupons, only one per order |

The same code (`TECH20`) is expired for Aoife but valid for Harry and Conor – coupons are looked up per customer.

**Demo products**

| Product | GBP / EUR (excl. VAT) | Stock | Use it to check |
|---|---|---|---|
| Oak Dining Table · Office Chair | 549.00 / 649.00 · 189.99 / 219.99 | 12 · 25 | Furniture coupon |
| Noise-Cancelling Headphones | 249.99 / 289.99 | 40 | Electronics coupon |
| 27" 4K Monitor | 329.99 / 379.99 | **1** | Last item, two customers |
| Walnut Bookshelf · Smart Desk Lamp | 239.50 / – · – / 59.95 | 8 · 30 | GBP only · EUR only |
| Mechanical Keyboard · Modular Sofa | 119.99 / 139.99 · 1,299.00 / 1,499.00 | **0** · **0** | Not sellable · backorder |
| Cotton Tote Bag · Gift Card Sleeve | 9.99 / 11.99 · 3.33 / 4.17 | 200 · 3 | No category · odd prices for rounding |

**Worked example** (also an automated test) – Aoife (IE, EUR, `HOME15`) buys Oak Dining Table + Headphones:

| Line | Net | Discount | VAT 23 % | Total |
|---|---:|---:|---:|---:|
| Oak Dining Table (furniture) | 649.00 | 97.35 | 126.88 | 678.53 |
| Headphones (coupon does not apply) | 289.99 | 0.00 | 66.70 | 356.69 |
| **Order** | **938.99** | **97.35** | **193.58** | **€1,035.22** |

**API** – the customer is identified by the `X-Customer-Email` header; errors are `{ "error": { "code", "message", "details"? } }`.

| Endpoint | What it does |
|---|---|
| `GET /api/me` | Profile: name, country, currency, VAT rate, usable coupons |
| `GET /api/products` | Catalog: VAT-inclusive price in the customer's currency, availability, `stockLeft` (1–5) |
| `POST /api/orders/quote` | Review of a cart: lines, discount, VAT, totals (read-only) |
| `POST /api/orders` | Place order: reserve stock and coupon, snapshot prices, start the payment window (`201`) |
| `GET /api/orders` | 50 most recent orders with actions and `serverTime` |
| `GET /api/orders/:id` | Details: lines, totals, statuses, deadline, attempts, email status, refund dates, `actions` |
| `POST /api/orders/:id/payments` | `{ "outcome": "SUCCESS" \| "FAILURE" }` → `201` with details; `422 ORDER_EXPIRED` / `ORDER_NOT_PAYABLE` |
| `POST /api/orders/:id/refund` | Full refund of a paid order → `202` (`REFUND_PENDING`); `422 ORDER_NOT_REFUNDABLE` |