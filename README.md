# Fena – Orders Module

Orders module for an existing e-commerce project: order creation with coupons and VAT, simulated payments with a 10-minute expiry, asynchronous confirmation emails with retries, full refunds and order management.

> Work in progress – sections marked _TODO_ are filled in as the implementation progresses.

## Tech stack

pnpm monorepo · Node 22 · TypeScript · Express 5 · Zod · PostgreSQL · Redis + BullMQ · React 19 + Vite + TanStack Query + React Router + Tailwind v4 · Vitest + Supertest

```
backend/    REST API (src/server.ts) and background worker (src/worker.ts)
frontend/   React app
database/   Prisma schema, migrations, client and seed (@fena/database); Postgres init scripts
shared/     Types and constants shared by backend and frontend (consumed as TS source)
docs/       Architecture diagram and notes
```

## Setup

Requirements: Node 22.12+ (`.nvmrc`), pnpm 10 (`npm i -g pnpm@10`), Docker.

```bash
cp .env.example .env
pnpm install
pnpm infra:up        # Postgres :5433, Redis :6379, Mailpit SMTP :1025 / UI http://localhost:8025
                     # + one-shot "migrate" container: applies migrations and seeds demo data

pnpm dev             # API http://localhost:3000 + web http://localhost:5173
pnpm dev:worker      # background worker (separate terminal): expiry every 15 s, outbox relay every 2 s, emails
                     # Bull Board (queues, retries, failed jobs): http://localhost:3001/queues
pnpm redrive:emails  # re-queue failed or stuck emails (order and refund confirmations) after fixing the cause
pnpm redrive:refunds # re-queue refunds stuck in REFUND_PENDING for more than 15 minutes

pnpm test            # automated tests (need `pnpm infra:up`; use the separate fena_test database)
pnpm test:e2e        # one browser test of the main flow (Playwright); first run once:
                     #   pnpm --filter @fena/e2e exec playwright install chromium
                     # needs `pnpm infra:up`; starts its own API :3100 + web :5174 on fena_test,
                     # so `pnpm dev` and the dev database are untouched. Don't run it together with
                     # `pnpm test` – both reset fena_test. The worker is not needed.
pnpm typecheck
```

Database commands (run against the local Postgres from `.env`):

```bash
pnpm db:migrate --name <change>   # after editing database/prisma/schema.prisma: creates a new SQL migration and applies it
pnpm db:deploy                    # apply pending migrations (what CI/CD and the migrate container run)
pnpm db:seed                      # add missing seed data (existing rows are kept)
pnpm db:reset                     # drop everything, re-apply migrations, re-seed
pnpm db:studio                    # browse data in Prisma Studio
```

## Demo data

**To see expiry without waiting 10 minutes**, set `PAYMENT_WINDOW_MINUTES=1` in `.env` and restart the API and the worker. The brief's 10 minutes is the default.

**To see email retries**, set `EMAIL_FAILURE_RATE=0.5` and restart the worker: some confirmation attempts fail, are retried with backoff (5, 10, 20, 40 s) and end up in Mailpit (http://localhost:8025) exactly once. The order stays paid the whole time; Bull Board shows the failed and retried attempts.

**To see refund retries**, set `REFUND_FAILURE_RATE=0.5` and restart the worker: some refund attempts fail at the fake payment provider and are retried with backoff (5, 10, 20, 40 s). The order shows "Refund pending" until one succeeds, then `REFUNDED` and the refund email arrives in Mailpit. If all 5 attempts fail the order stays `REFUND_PENDING` and `pnpm redrive:refunds` queues it again (after 15 minutes).

Seed data was created for this task (confirmed by Fena) and lives in `database/seed-data/`. Each record covers a specific case. There is no password; you identify yourself with one of these emails.

| Email | Country / currency | Coupons | Use it to check |
|---|---|---|---|
| `oliver.bennett@example.com` | GB / GBP | `WELCOME10` (10%, all) · `SUMMER25` (expired) | Basic GB flow, expired coupon rejected |
| `aoife.murphy@example.com` | IE / EUR | `HOME15` (15%, furniture) · `TECH20` (expired) | Category coupon, IE VAT 23%, worked example below |
| `harry.clarke@example.com` | **GB / EUR** | `TECH20` (20%, electronics) | Country and currency differ: GB VAT on EUR prices |
| `siobhan.walsh@example.com` | **IE / GBP** | none | IE VAT on GBP prices, order without a coupon |
| `emily.carter@example.com` | GB / GBP | `COMEBACK5` (5%, all) | 6 abandoned orders, 0 completed; ordering is not blocked |
| `conor.byrne@example.com` | IE / EUR | `WELCOME10`, `HOME15`, `TECH20` (all valid) | Several coupons; only one per order |

The same code (e.g. `TECH20`) is expired for Aoife but valid for Harry and Conor, so coupons are always looked up per customer.

| Product | GBP / EUR (excl. VAT) | Stock | Use it to check |
|---|---|---|---|
| Oak Dining Table · Office Chair | 549.00 / 649.00 · 189.99 / 219.99 | 12 · 25 | Furniture category coupon |
| Noise-Cancelling Headphones | 249.99 / 289.99 | 40 | Electronics category coupon |
| 27" 4K Monitor | 329.99 / 379.99 | **1** | Two customers buy the last item: only one succeeds |
| Walnut Bookshelf | 239.50 / – | 8 | **GBP only**: not available to EUR customers |
| Smart Desk Lamp | – / 59.95 | 30 | **EUR only**: not available to GBP customers |
| Mechanical Keyboard | 119.99 / 139.99 | **0** | Out of stock, cannot be sold |
| Modular Sofa | 1,299.00 / 1,499.00 | **0** | Out of stock but sellable (`allowSellingWhenOutOfStock`) |
| Cotton Tote Bag | 9.99 / 11.99 | 200 | No category: only all-category coupons apply |
| Gift Card Sleeve | 3.33 / 4.17 | 3 | Odd prices for rounding |

**Worked example** (also an automated test): Aoife (IE, EUR, `HOME15`) buys Oak Dining Table + Headphones.

| Line | Net | Discount | VAT 23% | Total |
|---|---:|---:|---:|---:|
| Oak Dining Table (furniture) | 649.00 | 97.35 | 126.88 | 678.53 |
| Headphones (electronics, coupon does not apply) | 289.99 | 0.00 | 66.70 | 356.69 |
| **Order** | **938.99** | **97.35** | **193.58** | **€1,035.22** |

## API

Every customer endpoint identifies the customer by the `X-Customer-Email` header (no authentication, see Technical decisions). Errors always have the shape `{ "error": { "code", "message", "details"? } }`; `INSUFFICIENT_STOCK` and `PRODUCT_NOT_AVAILABLE_IN_REGION` carry `details: { productId }` (from the quote and from "Place order"), so the UI can show the problem under the cart line it concerns. Specs: [`docs/specs/`](docs/specs/), terms: [`docs/glossary.md`](docs/glossary.md).

| Endpoint | What it does |
|---|---|
| `GET /api/me` | Customer profile: name, country, currency, VAT rate and usable coupons |
| `GET /api/products` | Catalog: VAT-inclusive unit price in the customer's currency, availability (`IN_STOCK` / `BACKORDER` / `OUT_OF_STOCK` / `NOT_AVAILABLE_IN_REGION`), `stockLeft` when 1–5 |
| `POST /api/orders/quote` | Order review for a cart: lines, discount, VAT, totals. Read-only |
| `POST /api/orders` | Place order: reserves stock and coupon, snapshots prices, starts the 10-minute payment window. `201` with order details |
| `GET /api/orders` | The customer's 50 most recent orders (summary + actions) and `serverTime` for the "Pay now · mm:ss" countdown |
| `GET /api/orders/:id` | Order details: lines, totals, statuses, deadline, payment attempts, confirmation and refund email status, refund dates, `actions` (`PAY`, `REQUEST_REFUND`) |
| `POST /api/orders/:id/payments` | Simulated payment, body `{ "outcome": "SUCCESS" \| "FAILURE" }`. `201` with order details for both outcomes (a declined card is a recorded attempt, not an HTTP error); `422 ORDER_EXPIRED` / `ORDER_NOT_PAYABLE` when the order cannot be paid |
| `POST /api/orders/:id/refund` | Request a full refund of a paid order, no body. `202` with order details (`REFUND_PENDING`); the worker refunds it shortly after. `422 ORDER_NOT_REFUNDABLE` when the order is not paid |

## Architecture

_TODO_ – diagram in `docs/`, what is implemented / simulated / needed for production.

## Technical decisions

| Decision | Why | Trade-off |
|---|---|---|
| **PostgreSQL is the single source of truth** (orders, stock, coupons, payment attempts, outbox, notification status) | Transactions and conditional updates give correctness under concurrency; state survives restarts | Redis/queues hold no business state, so the DB has to be reachable for anything to happen |
| **Atomic conditional updates** for every status transition, stock and coupon reservation (e.g. `PENDING → PAID` only if still `PENDING` and `expires_at > now()`) | Prevents overselling the last item and solves the payment-vs-expiry race without application-level locks; works across many API instances | Logic is partly in SQL `WHERE` clauses, which must be tested with a real database |
| **Transactional outbox** for side effects (confirmation email, refund) | `PAID` and "send email for order X" are committed together, so no email is lost if Redis is down at that moment; payment response never waits for email | Extra table and a relay process; delivery is at-least-once, so email sending must be idempotent (notification status in DB) |
| **Redis + BullMQ** for background jobs | Retries with exponential backoff, repeatable jobs, failed-job retention and a dashboard (Bull Board) out of the box | One more piece of infrastructure to run |
| **Separate worker process** (`src/worker.ts`, same codebase as the API) | Background work runs independently of API requests and of the browser; API and workers scale separately | Two processes to deploy and monitor |
| **Expiry by a repeatable sweep job (every ~15 s)** + deadline check in the payment endpoint | Works with no customer activity, survives restarts (`expires_at` is in the DB), runs once across all workers; the payment check means a sweep delay can never allow a late payment | An order may show `PENDING` for a few seconds after its deadline until the sweep runs |
| **Asynchronous refund** (`REFUND_PENDING` → worker → `REFUNDED`). The request locks the order, checks `PAID` and writes `REFUND_PENDING` + a `REFUND_REQUESTED` outbox event in one transaction (`202`); the relay puts it on a separate `refunds` queue | Mirrors real payment providers, where refunds are not instant; the customer gets an answer at once; a request committed while Redis is down is processed later; a double click gets `ORDER_NOT_REFUNDABLE` and creates one event. A separate queue keeps refunds independent of email load | The UI must show an intermediate status |
| **Refund job = lock, refund, record – in one transaction**, like payment: `SELECT … FOR UPDATE` on the order; anything other than `REFUND_PENDING` → skip without calling the provider; refund the full total via the provider (referencing the successful charge); then `REFUNDED`, stock returned (product-id order), `completedOrdersCount − 1`, an `ORDER_REFUNDED` outbox event and a refund notification | The job is idempotent: a redelivered or re-driven job, or two workers, refund once (proven by a test that fails without the lock). If the provider fails the transaction rolls back and nothing changes | Same trade-off as payment: a provider call inside a transaction. If the transaction hit Prisma's 5 s timeout *after* the provider refunded, it would roll back and the retry would refund again – harmless with the instant fake, which is why production uses an idempotency key and the provider's refund webhook (see Production readiness). An order without a successful charge is never refunded: the job fails at once without retries |
| **Refund failures: 5 attempts with exponential backoff, then the order stays `REFUND_PENDING`** (no `REFUND_FAILED` status, no refund-attempts table); `pnpm redrive:refunds` queues refunds pending for more than 15 minutes with a new job id | Money is never half-refunded and the order never claims a refund that did not happen; failures are visible in Bull Board and the logs; re-queuing is safe because the job is idempotent | Support needs the dashboard to see why a refund failed; the customer sees "Refund pending" until it is fixed. Re-drive does not check whether an older job for the order is still waiting, so an order can get two jobs; the second one is skipped (`REFUNDED`) or waits for the lock, so the money is returned once. Up to 100 orders per run |
| **Refund confirmation email through the same outbox → `emails` queue → email job** as the order confirmation (one send routine, a renderer per notification type; HTML only) | Same guarantees as the confirmation: never lost, retried, never sent twice by retries, failures never change the order | The email arrives a few seconds after the refund (one more relay cycle) |
| **Pricing only on the server** (pure functions in `pricing.service.ts`), quote endpoint for the review step | One implementation of money rules, easy to unit test; the frontend cannot show a total different from what is charged | An extra request when the cart changes |
| **Integer minor units, per-line half-up rounding**, prices/VAT/coupon snapshotted on the order | No floating-point errors; later price or coupon changes do not alter existing orders | Totals can differ by a cent from rounding the order total once; this is the documented rule |
| **Double-submit protection: disabled button while the request runs + atomic conditional transitions** (no idempotency keys) | A second "Pay" waits for the order lock, then finds the order already `PAID` and is rejected before reaching the provider, so there is never a double payment (proven by a test with a slowed provider); a duplicate "Place order" cannot take the same coupon and its order simply expires. Simple and enough for a fake provider | A duplicate order can briefly hold stock. In production, "Place order" and "Pay" would take an `Idempotency-Key` header and pass it on to the payment provider |
| **"Place order" = quote as a pre-check + one transaction as the authority.** The transaction reserves stock with a conditional update per line (`inStock >= qty` or backorder allowed), inserts the order with its snapshot, then reserves the coupon with a conditional update (`not expired and not reserved`). 0 rows updated → error → everything rolls back | The same code prices the review and the order, so they cannot differ. The conditional `UPDATE` is what makes concurrent orders safe: Postgres locks the row, the second request waits and re-checks the condition against the committed value | A conflict detected only inside the transaction returns the same error as the quote, so the frontend has one way to handle it |
| **Busy-database errors → `503 TRY_AGAIN`** (Prisma `P2028` transaction timeout, `P2034` write conflict / deadlock), with `Retry-After: 1` | Under a burst of orders for the same product, transactions queue on the row lock; one that waits longer than Prisma's 5 s limit is rolled back. The customer gets a clear "try again" instead of a 500, and nothing is reserved. Verified by holding the Monitor row lock for 7 s | The customer has to retry. In production: a client retry with backoff, and monitoring of how often it happens |
| **Stock rows are locked in product-id order** (plain string comparison, not locale-aware) | Two orders for the same products always lock them in the same order, so they cannot deadlock each other; the order is the same on every server regardless of locale | None worth mentioning; one `sort` |
| **Conflicts return `422` with the quote's codes** (`INSUFFICIENT_STOCK`, `COUPON_IN_USE`), not `409` | For the customer it is the same situation whether it is found in the review or at placement; the frontend reacts to `error.code` | Less "pure" HTTP semantics |
| **The server computes `actions` for each order** (`PAY` while pending and before the deadline, `REQUEST_REFUND` when paid) | Business rules stay on the server; the UI renders only the buttons it receives, and list and details use the same function | The UI cannot show an action the server has not implemented yet |
| **Order list returns `{ orders }`, the 50 most recent, no pagination** | A demo customer has a handful of orders; the limit keeps the response bounded; the object shape allows adding `nextCursor` later without breaking clients | A customer with more than 50 orders cannot see the older ones (see Production readiness) |
| **Payment = lock the order row, check, charge, record – in one transaction.** `SELECT … FOR UPDATE` on the order; check `PENDING` and `expiresAt > now()` by the database clock; call the (fake) provider; write the attempt, and on success `PAID`, coupon used up, counter, outbox event and notification | Whoever locks the order first decides. A second "Pay" (double click, second tab) waits and gets `ORDER_NOT_PAYABLE`; the expiry routine waits and skips the paid order. Nobody is ever charged for an order that could not be paid, so no compensation (automatic refund) is needed | A provider call inside a database transaction. Fine with the instant fake. With a slow real provider the transaction could hit Prisma's 5 s timeout *after* the charge succeeded, roll back and answer `503 TRY_AGAIN` – a retry would then charge twice. That is why a real provider must be integrated asynchronously (see Production readiness) |
| **Expiry as a plain service function** (`expireOverdueOrders()`): up to 100 overdue orders per run, one short transaction per order that claims the order with `SELECT … FOR UPDATE SKIP LOCKED` (still `PENDING` and past the deadline), marks it `EXPIRED` / `CANCELLED`, returns stock, releases the coupon, abandoned count +1 | The worker only schedules it; tests call it directly. Several workers can run it at once – each order is claimed by exactly one. `SKIP LOCKED` means an order being paid right now is skipped instead of waited for, so one slow payment never holds up the rest of the batch; the next run sees it `PAID`. A failing order is logged and the rest continue | A large backlog drains 100 orders per run (~15 s) |
| **One global lock order**: order row → product rows (by product id) → coupon → customer | Every operation that touches several rows (place order, pay, expire) takes locks in this order, so they cannot deadlock each other | A rule developers must keep when adding new operations |
| **Deadlines compared with the database clock** (`now()` in SQL) in payment and expiry; `paidAt` is the database time too. The `PENDING → PAID` update repeats both conditions (`PENDING`, `expiresAt > now`) as a safety net. Postgres `now()` is the start time of the transaction, so the deadline is judged when the payment starts: **a payment that began inside the window wins**, even if the provider answers a moment after the deadline | Payment and expiry never disagree about whether the window is still open, whatever the API servers' clocks say | Part of the logic is in SQL |
| **Failed payment = `201` with the order details**, not an HTTP error | The request was processed and an attempt was recorded; the outcome is data. The frontend renders the same order details for both outcomes | Clients must look at the order, not the status code, to see the outcome |
| **Cart only in the browser**; the order is created on "Place order" | No server state for carts that are never bought; stock is reserved only for real orders | Cart is not shared across devices |
| **Identification by email in the `X-Customer-Email` header**, no authentication | Authentication is out of scope; the email is required anyway to create an order. One rule for every customer endpoint; the email stays out of URLs and logs; in production the header is replaced by a token without changing the endpoints | Anyone who knows an email can act as that customer (see Limitations) |
| **Concurrency tests with real parallel requests and with a held row lock** | `Promise.all` proves the outcome of a race; holding `SELECT … FOR UPDATE` on the Monitor/coupon row makes the request pass the quote and then wait inside its transaction, so the in-transaction check and the rollback are tested deterministically, independent of timing | The lock-based tests are a little more code to read |
| **Integration tests against a real Postgres test database** (`fena_test`), reset + re-seeded before each test file, files run one at a time | Stock, coupon and status rules live partly in SQL conditions; only a real database proves them. Seed data doubles as test fixtures | Tests need Docker running and are slower than mocks |
| **Express 5 + Zod**, routes → controllers → services | Familiar and readable; Express 5 forwards async errors; Zod validates input and env at the boundary; services are reused by the worker and tested directly | Less built-in structure than e.g. NestJS, so conventions are documented instead |
| **Prisma used directly in services** (no repository layer) | Less indirection for a module of this size | Services depend on Prisma; a repository layer could be introduced if the module grows |
| **Prisma migrations** instead of a single `schema.sql` run by Postgres on first start | The schema can change without dropping the database; every migration is a plain, reviewable SQL file; the same `migrate deploy` runs locally (migrate container) and in CI/CD | One more tool to learn; the Prisma client must be generated after install |
| **Migrate container in Docker Compose** (`migrate deploy` + seed, then exits) | `docker compose up` gives a ready database with no manual steps; seed only adds missing rows, so restarting never resets stock or orders | Image build on first `up` takes a minute |
| **pnpm monorepo**: `backend/`, `frontend/`, `database/`, `shared/` | Clear separation; `shared/` holds the API contract (types, Zod schemas) so frontend and backend cannot drift. No business logic in `shared/` | Workspace setup is slightly more complex than separate projects |
| **TypeScript run with `tsx`**, typechecked with `tsc` | No build step; `shared/` is consumed as TS source | Production would add a bundling step (see Production readiness) |
| **Job schedulers in Redis** (`upsertJobScheduler`): `expire-orders` every 15 s, `relay-outbox` every 2 s | The schedule survives worker restarts, is registered idempotently (no duplicates when several workers start), and each tick runs on one worker | Needs Redis; if Redis is down nothing is scheduled (the database still holds all state, so work resumes when Redis returns) |
| **Outbox relay every 2 s** instead of `LISTEN/NOTIFY` or publishing from the API | One simple path for every event; up to 100 events per run claimed with `FOR UPDATE SKIP LOCKED`; each event is published on its own, so one that cannot be published is logged and skipped instead of blocking the rest; `jobId` = event id, so republishing (e.g. the commit failed after publishing) never creates a second job | Up to ~2 s between payment and the email job |
| **Email job: temporary vs permanent failures.** SMTP `5xx` (e.g. mailbox does not exist) → `FAILED` at once (BullMQ `UnrecoverableError`); anything else (connection, timeout, `4xx`, simulated outage, a broken PDF) → retried 5 times with exponential backoff, then `FAILED`. Every failure stores `attempts` and `lastError` | Short outages heal themselves; an address that can never work does not waste attempts; support can see why a confirmation failed | A `5xx` caused by a misconfigured server would also fail at once (re-drive fixes it) |
| **At-least-once email delivery**: send first, then mark `SENT`; a job never sends when the notification is already `SENT` | A confirmation is never lost, which the brief requires | A worker crash exactly between sending and marking `SENT` sends one duplicate (production: provider idempotency key / `Message-ID` = notification id) |
| **Re-drive script** (`pnpm redrive:emails`) for `FAILED` confirmations and for `PENDING` ones older than 15 minutes | Support can re-send after fixing the cause (e.g. the customer's address, owned by customer management). Stuck `PENDING` covers the case where even recording the failure failed (database down during the retry). The status is set back to `PENDING` first and the job queued second, so a job that fails instantly cannot be overwritten | A stuck confirmation whose original job is still waiting (Redis backlog > 15 min) could be queued twice; the `SENT` check still prevents a second email in normal operation |
| **Bull Board in the worker on `127.0.0.1:3001`**, not on the API | Shows queues, retries and failures for the demo; the public API has no admin tool and no authentication; a second worker on the same machine keeps running without the dashboard when the port is taken | Local ops tool only (production: behind VPN / admin SSO) |
| **Worker resilience**: every queue and worker logs its `error` events with its name; SMTP connection/socket timeouts of 10–20 s; graceful shutdown waits for running jobs | A Redis blip or a hanging SMTP server is visible in logs and cannot hold a job for minutes; a deploy does not cut an email in half | — |
| **Fake payment provider behind an interface**, Mailpit + `EMAIL_FAILURE_RATE` for email | Real providers are out of scope; failure injection demonstrates retries locally | Webhooks and provider-specific errors are not exercised |
| **Payment countdown on the server clock**: seconds left = `expiresAt − serverTime` from the response, minus the time elapsed locally since it arrived (pure function, ticks every second) | A device clock that is minutes off cannot show time that the server will not accept; the countdown is display only, the server decides | Network latency of the response (milliseconds) is not subtracted; at 0 the page shows "Payment window closed" at once and refetches the order once, even if the expiry sweep has not run yet |
| **Refund progress by polling the order: every 2 s, after 60 s every 10 s** (TanStack Query `refetchInterval` only while `REFUND_PENDING`; the 60 s are measured on the server clock, `serverTime − refundRequestedAt`) | The worker usually refunds within seconds, so the page turns "Refunded" by itself; a slow or stopped worker gets a calm "taking longer – we'll email you" message instead of hammering the API; survives a reload | Polling instead of push (no WebSocket/SSE): up to 10 s delay after a minute; production with many users would push the status change |
| **One Playwright end-to-end test of the main flow**, in its own `e2e/` workspace; Playwright starts the API (:3100) and the web app (:5174) against `fena_test` and resets it before the run | Proves that UI, API, pricing, coupon, order and payment work together in a real browser with one command; the app packages stay unchanged and `pnpm dev` keeps running | Only the happy path plus one failed payment; slower than unit tests and needs Docker and a downloaded Chromium; cannot run at the same time as `pnpm test` (shared test database) |
| **Toasts with `react-toastify`**, wrapped by our own `useToast()` | Ready-made, accessible notifications (stacking, auto-close, pause on hover, close button, `role` per toast) instead of maintaining our own; pages only call `useToast()`, so the library can be swapped in one file | One more runtime dependency (plus its only dependency `clsx`) and its CSS in the bundle; styled through `--toastify-*` variables rather than Tailwind classes |

## Business assumptions

Rules that were unclear in the brief and how we decided them.

**Customer and catalog**
- The customer identifies by email before browsing (no login, no password). An unknown email is rejected. "My orders" shows the orders of that email. Emails are compared case-insensitively.
- The email is remembered in the browser (localStorage) until the customer clicks "Not you? Change". The "Who's shopping?" screen lists the six seed customers ("Demo customers") so a reviewer can try every scenario with one click. This is a demo convenience only: a real shop would never list its customers.
- Prices depend on the customer: order currency = `customer.orderCurrency`, VAT rate = `customer.deliveryCountry`. A GB customer may pay in EUR and an IE customer in GBP.
- The catalog shows prices **including VAT** in the customer's currency. A product without a price in that currency is shown as "Not available in your region" and cannot be ordered (the API rejects it too).
- An out-of-stock product can be ordered only if `allowSellingWhenOutOfStock` is true. The catalog shows it as `BACKORDER` ("Ships when back in stock") so the customer knows delivery takes longer.
- The catalog shows "Only N left" for 1–5 units; above that the exact stock is not revealed. Products that can be backordered never show it, because they cannot run out.
- The catalog shows the unit price **including** VAT; the order review shows the unit price **excluding** VAT plus the breakdown per line (net, discount, VAT, line total). Checkout totals are authoritative: VAT is rounded per line, so 3 × Gift Card Sleeve costs £11.99 while 3 × the catalog price (£4.00) would be £12.00. The server amount is what is charged.
- The customer profile lists only usable coupons (not expired, not reserved), so the customer can pick one instead of typing it. Order counters are internal and not shown to the customer.
- `allowSellingWhenOutOfStock = true` means **unlimited backorders**: stock may go below zero (`-2` = 2 units owed). The existing field is a plain boolean with no limit, and product management is out of scope. Expiry and refund add the reserved quantity back, so stock always balances.

**Pricing**
- Standard VAT of the delivery country applies to all products: **GB 20%, IE 23%** (kept in config).
- Seed prices are in minor units and exclude VAT. Calculation is per line: net → discount → VAT on the discounted amount → line total. **The discount is applied before VAT.**
- Discount and VAT are rounded **per line, half-up**; order totals are the sums of the rounded line values.
- The order stores a snapshot of unit prices, VAT rate, coupon code and percentage at creation time.

**Coupons**
- At most **one coupon per order**, looked up in the customer's own coupons. Codes are matched case-insensitively, ignoring surrounding spaces (`home15 ` = `HOME15`).
- An expired coupon is rejected.
- A category coupon discounts only lines of that category. If no line matches, it is rejected with a clear message. A coupon with no category applies to all lines.
- In the order review the customer types a code or picks one of their usable coupons. A refused coupon (expired, not found, already in an order awaiting payment, wrong category – also when a cart change removes the last matching line) shows the server's message under the coupon field and is taken off the cart, so the review continues without a discount. The applied coupon is kept with the cart in the browser.
- Coupons are **single-use**: reserved when the order is created (cannot be used in two active orders), released if the order expires, consumed when paid, and **not returned after a refund**.

**Cart and order review**
- The cart lives only in the browser (localStorage), **one cart per customer email**, and holds product ids, quantities and the coupon code, never prices. Switching customer shows that customer's own cart; adding to the cart creates nothing on the server.
- "Place order" re-checks everything on the server. A stock or region problem is shown under the cart line it concerns (one at a time – the server stops at the first problem), a refused coupon under the coupon field; the cart stays as it was. After a successful order the cart (items and coupon) is emptied and the payment page opens. "Busy – please try again" (`503 TRY_AGAIN`) leaves the cart untouched.
- The order review asks the server for a quote after every cart change (300 ms debounce); "Place order" stays disabled while prices update or the server reports a problem. A product that is no longer in the catalog is removed from the cart with a message.
- In the catalog the quantity is limited to the stock left when only a few are left (1–5), otherwise to 100; adding more than that is refused with a message. The server checks stock again at review and at "Place order".
- Products with `category: null` are shown as "General" (the design's "Accessories" is not a category in the data).
- An order has 1–50 lines, each product at most once, quantity 1–100 per line (protection against absurd requests; duplicates must be merged by changing the quantity).
- The order review (quote) is read-only: it checks stock and coupon availability but reserves nothing. The authoritative check happens when the order is placed.
- When several things are wrong, the first error is returned in this order: customer → product exists → price in currency → stock → coupon.

**Orders and payments**
- The order is created before payment ("Place order"), with status `PENDING`; stock and coupon are reserved at that moment.
- "Place order" prices the cart again. If something changed since the review, the order has the current amount and the payment screen shows it before the customer pays; if stock or the coupon is gone, the order is rejected and the cart stays as it was.
- A customer may have several orders awaiting payment at the same time (no rule against it in the brief); each reserves its own stock, and a coupon can still be in only one.
- The cart is emptied after "Place order". "Order again" is offered on every order that is not awaiting payment: it **replaces** the current cart with the order's products and quantities, **without the coupon** (coupons are single-use), and opens the review, where a new quote checks current prices, stock and region.
- Between the deadline and the next expiry sweep (a few seconds) an order still shows `PENDING`, but without the `PAY` action; payment is refused by the server.
- Order numbers start at `#1` and may have gaps: an order rejected inside the transaction (e.g. a lost race for a coupon) has already taken a number from the Postgres sequence. Numbers only need to be unique and increasing, not consecutive. Another customer's order is reported as "not found", so its existence is not revealed.
- "My orders" shows the 50 most recent orders. "N items" is the number of different products in the order. The list offers "Pay now · mm:ss" while an order can be paid and "View" otherwise; refunds are requested from the order details only.
- The customer has **10 minutes** to pay. A failed payment does not end the order; it can be retried until the deadline. After the deadline the order becomes `EXPIRED`, and stock and coupon are released.
- Payment status: `PENDING` → `PAID` | `EXPIRED`; `PAID` → `REFUND_PENDING` → `REFUNDED`. Order status: `AWAITING_PAYMENT` → `CONFIRMED` → `REFUNDED`, or `AWAITING_PAYMENT` → `CANCELLED`.
- The confirmation email is sent after a successful payment only: HTML order summary plus a PDF "DEMO INVOICE" (demo seller details, invoice number `DEMO-<order number>`, not a legal VAT invoice). It is sent to the email of the customer account; an address that does not exist fails the notification at once and support re-sends it after the address is fixed. A failed payment is shown on the site only. Email failures never change the payment or order status.
- A payment attempt is recorded only when the payment provider was actually called. Clicking "Pay" on an expired or already paid order is rejected without an attempt.
- The amount charged is always the order total stored on the server; the client cannot send an amount.
- The coupon is used up (`expired = true`) when the order is paid and stays linked to that order.
- The payment window is configurable (`PAYMENT_WINDOW_MINUTES`, default 10 as required).

**Refunds**
- Only **full** refunds of **paid** orders; the amount is always the order total. No partial refunds or single-line refunds.
- **No time limit** for requesting a refund (the brief names none; a real shop would have e.g. 14 or 30 days).
- The customer who owns the order requests it; there is no approval step by the shop. The refund is requested from the order details only (with a confirmation that names the amount and, when there is one, that the coupon is not returned), not from the orders list.
- The refund is processed asynchronously: the order shows `REFUND_PENDING` (order status still `CONFIRMED`) until the worker has refunded it, then `REFUNDED` / `REFUNDED`.
- On refund, stock is returned (also for backorder products) and `completedOrdersCount` goes down by 1. The coupon stays used up.
- After the refund the customer gets a **refund email** (HTML: amount refunded, lines, coupon note; no PDF credit note). If the refund comes before the order confirmation was sent, the confirmation is still sent – the payment really happened. The two emails are independent jobs, so while the confirmation is being retried the refund email can arrive first.

**Customer counters**
- Paid → `completedOrdersCount + 1`; expired → `abandonedOrdersCount + 1`; refunded → `completedOrdersCount − 1`. Updated in the same transaction as the status change.
- A high abandoned count does **not** block ordering (no such rule in the brief).

## Limitations

- **The whole test suite needs Docker**, including the pure pricing unit tests, because the test setup migrates the test database before any file runs. Splitting unit and integration tests into separate Vitest projects would let unit tests run without a database.
- **No cap on backorders.** A product with `allowSellingWhenOutOfStock` can be ordered without limit. In a real shop the product team would own e.g. a `backorderLimit` field; the Orders module would only need to add it to the stock reservation condition.

- **Prices are taken from the pre-check.** If a product price changed in the milliseconds between the quote pre-check and the transaction, the order keeps the earlier price. Product management is out of scope, so prices do not change in this system.
- **Reservations of unpaid orders are released within one sweep cycle** (~15 s) after `expiresAt`; during that time the coupon is still reported as "in use" and payment is already refused.
- **A confirmation email can rarely be sent twice** (at-least-once, see Technical decisions).
- **Bull Board has no authentication**; it listens on localhost only.
- **The demo invoice is not a legal VAT invoice** (no gap-free invoice numbering, demo seller data).
- **Expiry failures are only logged.** An order whose expiry keeps failing (e.g. a bug) is retried on every run and logged each time; with 100 such orders the batch would stop making progress. Production would add a metric and an alert on failed expiries.
- **`expiresAt` is set from the API server's clock** while payment and expiry compare it with the database clock. With NTP-synchronised servers the difference is negligible.

- **A refund whose 5 attempts failed waits for support.** It stays `REFUND_PENDING` until `pnpm redrive:refunds` is run (or the job is retried in Bull Board); there is no automatic re-drive or alert.
- **No PDF credit note** for refunds; the refund email is a plain HTML summary.

## Production readiness

- **Email provider** (SES / SendGrid / Postmark) instead of Mailpit, with bounce and complaint **webhooks** marking notifications `FAILED`, and the notification id as idempotency key / `Message-ID`.
- **Bull Board behind VPN or admin SSO**; metrics and alerts on failed jobs, failed expiries, outbox events older than a minute and confirmations stuck in `PENDING`.
- **Re-drive as an admin action** instead of a script, for emails and refunds.
- **Refunds with a real provider:** call the provider's refund API with an **idempotency key** (the order id) outside the database transaction, then a short transaction records `REFUNDED`; the provider's refund webhook confirms it. Alert on orders `REFUND_PENDING` for longer than e.g. 15 minutes. A refund window and a credit note (legal document) would be added with the finance team.

- **Order list pagination:** cursor pagination on the order number (`GET /api/orders?cursor=1042` → `nextCursor`), so new orders don't shift pages and large histories stay fast.
- **Price-change check on "Place order":** the client sends the reviewed `expectedTotalMinor`; the server rejects with `409 PRICE_CHANGED` if it differs. Not needed while prices cannot change.
- **Idempotency keys** for "Place order" and "Pay" (see Technical decisions).
- **Real payment provider:** payment becomes asynchronous. The API creates a payment intent with the provider (outside any database transaction) and returns; the provider confirms through a **webhook**, which runs the same conditional `PENDING → PAID` transition. A confirmation that arrives after the order expired triggers an automatic refund. Webhooks are verified by signature and are idempotent by provider reference. Every charge request carries an **`Idempotency-Key`** (e.g. the payment attempt id), so a retried request – after a timeout, a `503 TRY_AGAIN` or a double click – is recognised by the provider and never charges twice. Today the charge runs inside the database transaction (fine with the instant fake); with a real provider a transaction that times out *after* a successful charge would roll back the order while the money is taken, which is exactly what this design prevents.

_TODO_

## Testing

Tests are written at five seams, each scenario at the cheapest seam that proves it:

1. **Pricing module** (pure functions, no database) – all money maths: the worked example, GB vs IE VAT, coupon category rules, half-up rounding at exactly .5, odd prices, totals as sums of rounded lines.
2. **HTTP API** (Supertest + real Postgres test database) – customer identity, input validation, product availability per currency, stock, per-customer coupon lookup (expired / not found / in use / not applicable), and that the quote changes nothing in the database.
   - Profile and catalog: usable coupons only, all four availability values, `stockLeft` boundary, VAT-inclusive prices per customer.
   - Placing an order: worked example, order totals equal quote totals, stock and coupon reserved, backorder below zero, every rejection leaves the database unchanged.
   - **Concurrency:** two customers race for the last Monitor (exactly one wins, stock never below 0); the loser's other reservations are rolled back; one coupon cannot end up in two orders. Two tests hold a row lock so the conflict is guaranteed to be detected *inside* the transaction, proving the rollback deterministically. A mutation check (removing the `inStock >= qty` or `reservedByOrderId IS NULL` condition) makes these tests fail.
   - Details and list: snapshot survives price changes, actions per status and after the deadline, another customer's order → 404, newest first, 50 limit.

   - **Payments:** declined card keeps the order open and allows retry; success confirms the order, uses up the coupon, counts the order and writes exactly one outbox event and one notification; the amount comes from the server; expired / paid / refunded orders are rejected without calling the provider; another customer's order → 404. **Double click** with a slowed provider: exactly one charge (fails without the row lock).
3. **Expiry routine, called directly** (no HTTP – the worker will call it the same way): stock and coupon released, abandoned count +1, orders in the window and paid orders untouched, a second run does nothing, two concurrent runs expire each order once (fails without the `PENDING` condition), batch of 100.
   - **Payment versus expiry:** the provider is slowed until the deadline passes and the expiry routine runs meanwhile. It skips the order being paid (locked) but expires another overdue order in the same batch; the payment wins and its stock is not returned. Fails without `FOR UPDATE` in payment (the routine expires the order being paid) and without `SKIP LOCKED` (the routine waits for the payment and times out).

4. **Worker jobs, called directly** (real database and Redis with a test queue prefix; email provider replaced in the test): relay publishes each event once (fails without `jobId`), an unpublishable event does not block the others; the email job sends once and marks `SENT`, never sends twice, keeps temporary failures (including a PDF failure) `PENDING` and rethrows, marks the last attempt and SMTP `550` `FAILED`; content (worked example `€1,035.22`, escaping, PDF with page breaks for 50 long lines); re-drive (failed and stuck, never overwrites a `FAILED` written by a job, keeps `FAILED` when Redis is down); schedulers registered once; named error logs; dashboard on the worker only and a second worker survives a taken port.
5. **End to end** (Redis + BullMQ workers + Mailpit): payment is `PAID` immediately, the email fails twice and Mailpit receives **exactly one** confirmation; an email that always fails ends `FAILED` after 5 attempts while the order stays `PAID` (fails with 1 attempt instead of 5).

**Frontend** (Vitest, pure modules, no DOM – part of `pnpm test`): formatting (`€1,035.22`, `£205.19`, `23%`), cart (add merges, quantity clamped to 1…stock left, one cart per customer email, coupon replace/remove, Order again drops the coupon, damaged storage), payment countdown on the server clock (correct with a device clock minutes off, never negative, amber under 2:00 and red under 0:30), refund polling (2 s, after 60 s 10 s), status labels, timeline, line-problem mapping, demo customers = seed. **Mutation check** (9 Dec): 25 deliberate bugs in these modules – countdown on the device clock or ignoring elapsed time, thresholds off by one (`<= 120`, `<= 30`), quantity ignoring the stock limit or below 1, a second line instead of merging, one cart for all customers, a case-sensitive cart key, a coupon kept by Order again, refund polling stuck at 2 s or measured on the device clock, money rounded to whole units, backorder blocked, … – each made at least one test fail. One survived at first (a line problem was matched without checking the error code); the test was strengthened and now catches it.

**Browser end to end** (`pnpm test:e2e`, Playwright, one scenario): Aoife via "Demo customers" → Oak Dining Table + Headphones → `HOME15` → summary **€1,035.22** → Place order → failed payment (message, buttons still there) → successful payment → "Payment confirmed" → My orders shows the order as Paid. `fena_test` is migrated, emptied and re-seeded before every run, so re-runs give the same result. Refunds and expiry are not in the browser test (they need the worker / time; covered by the backend tests above).

**Refunds** (at the same seams):
- HTTP: a paid order → `202`, `REFUND_PENDING`, one `REFUND_REQUESTED` event, nothing else changes yet; pending / expired / refund pending / refunded → `422`; double click → one `202` and one `422`, one event; another customer's order → `404`.
- Refund service, called directly: full total refunded referencing the successful charge, stock back (Monitor 0 → 1, Sofa −1 → 0), completed −1, coupon stays used, one `ORDER_REFUNDED` event and a `PENDING` refund notification; a second run is skipped and calls the provider once; **two concurrent runs refund once** (fails without `FOR UPDATE`); a provider failure changes nothing.
- Jobs: relay maps both refund events to their queues; refund email content and failure handling; re-drive of stuck refunds and failed refund emails.
- End to end: pay → refund → relay → refund job → `REFUNDED` → Mailpit has the confirmation and the refund email; a provider outage on the first attempt is retried.

## AI-assisted development

_TODO_
