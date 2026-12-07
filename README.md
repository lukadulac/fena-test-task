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
pnpm dev:worker      # background worker (separate terminal)

pnpm test            # automated tests (need `pnpm infra:up`; use the separate fena_test database)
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
| **Asynchronous refund** (`REFUND_PENDING` → worker → `REFUNDED`) | Mirrors real payment providers, where refunds are not instant; uses the same outbox/queue path | The UI must show an intermediate status |
| **Pricing only on the server** (pure functions in `pricing.service.ts`), quote endpoint for the review step | One implementation of money rules, easy to unit test; the frontend cannot show a total different from what is charged | An extra request when the cart changes |
| **Integer minor units, per-line half-up rounding**, prices/VAT/coupon snapshotted on the order | No floating-point errors; later price or coupon changes do not alter existing orders | Totals can differ by a cent from rounding the order total once; this is the documented rule |
| **Double-submit protection: disabled button while the request runs + atomic conditional transitions** (no idempotency keys) | A second "Pay" finds the order already `PAID` and is rejected, so there is never a double payment; a duplicate "Place order" cannot take the same coupon and its order simply expires. Simple and enough for a fake provider | A duplicate order can briefly hold stock. In production, "Place order" and "Pay" would take an `Idempotency-Key` header and pass it on to the payment provider |
| **Cart only in the browser**; the order is created on "Place order" | No server state for carts that are never bought; stock is reserved only for real orders | Cart is not shared across devices |
| **Identification by email in the `X-Customer-Email` header**, no authentication | Authentication is out of scope; the email is required anyway to create an order. One rule for every customer endpoint; the email stays out of URLs and logs; in production the header is replaced by a token without changing the endpoints | Anyone who knows an email can act as that customer (see Limitations) |
| **Integration tests against a real Postgres test database** (`fena_test`), reset + re-seeded before each test file, files run one at a time | Stock, coupon and status rules live partly in SQL conditions; only a real database proves them. Seed data doubles as test fixtures | Tests need Docker running and are slower than mocks |
| **Express 5 + Zod**, routes → controllers → services | Familiar and readable; Express 5 forwards async errors; Zod validates input and env at the boundary; services are reused by the worker and tested directly | Less built-in structure than e.g. NestJS, so conventions are documented instead |
| **Prisma used directly in services** (no repository layer) | Less indirection for a module of this size | Services depend on Prisma; a repository layer could be introduced if the module grows |
| **Prisma migrations** instead of a single `schema.sql` run by Postgres on first start | The schema can change without dropping the database; every migration is a plain, reviewable SQL file; the same `migrate deploy` runs locally (migrate container) and in CI/CD | One more tool to learn; the Prisma client must be generated after install |
| **Migrate container in Docker Compose** (`migrate deploy` + seed, then exits) | `docker compose up` gives a ready database with no manual steps; seed only adds missing rows, so restarting never resets stock or orders | Image build on first `up` takes a minute |
| **pnpm monorepo**: `backend/`, `frontend/`, `database/`, `shared/` | Clear separation; `shared/` holds the API contract (types, Zod schemas) so frontend and backend cannot drift. No business logic in `shared/` | Workspace setup is slightly more complex than separate projects |
| **TypeScript run with `tsx`**, typechecked with `tsc` | No build step; `shared/` is consumed as TS source | Production would add a bundling step (see Production readiness) |
| **Fake payment provider behind an interface**, Mailpit + `EMAIL_FAILURE_RATE` for email | Real providers are out of scope; failure injection demonstrates retries locally | Webhooks and provider-specific errors are not exercised |

## Business assumptions

Rules that were unclear in the brief and how we decided them.

**Customer and catalog**
- The customer identifies by email before browsing (no login, no password). An unknown email is rejected. "My orders" shows the orders of that email. Emails are compared case-insensitively.
- Prices depend on the customer: order currency = `customer.orderCurrency`, VAT rate = `customer.deliveryCountry`. A GB customer may pay in EUR and an IE customer in GBP.
- The catalog shows prices **including VAT** in the customer's currency. A product without a price in that currency is shown as "Not available in your region" and cannot be ordered (the API rejects it too).
- An out-of-stock product can be ordered only if `allowSellingWhenOutOfStock` is true.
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
- Coupons are **single-use**: reserved when the order is created (cannot be used in two active orders), released if the order expires, consumed when paid, and **not returned after a refund**.

**Cart and order review**
- An order has 1–50 lines, each product at most once, quantity 1–100 per line (protection against absurd requests; duplicates must be merged by changing the quantity).
- The order review (quote) is read-only: it checks stock and coupon availability but reserves nothing. The authoritative check happens when the order is placed.
- When several things are wrong, the first error is returned in this order: customer → product exists → price in currency → stock → coupon.

**Orders and payments**
- The order is created before payment ("Place order"), with status `PENDING`; stock and coupon are reserved at that moment.
- The customer has **10 minutes** to pay. A failed payment does not end the order; it can be retried until the deadline. After the deadline the order becomes `EXPIRED`, and stock and coupon are released.
- Payment status: `PENDING` → `PAID` | `EXPIRED`; `PAID` → `REFUND_PENDING` → `REFUNDED`. Order status: `AWAITING_PAYMENT` → `CONFIRMED` → `REFUNDED`, or `AWAITING_PAYMENT` → `CANCELLED`.
- The confirmation email is sent after a successful payment. Email failures never change the payment or order status.

**Refunds**
- Only full refunds of paid orders. The refund is processed asynchronously. Stock is returned on refund.

**Customer counters**
- Paid → `completedOrdersCount + 1`; expired → `abandonedOrdersCount + 1`; refunded → `completedOrdersCount − 1`. Updated in the same transaction as the status change.
- A high abandoned count does **not** block ordering (no such rule in the brief).

## Limitations

- **The whole test suite needs Docker**, including the pure pricing unit tests, because the test setup migrates the test database before any file runs. Splitting unit and integration tests into separate Vitest projects would let unit tests run without a database.
- **No cap on backorders.** A product with `allowSellingWhenOutOfStock` can be ordered without limit. In a real shop the product team would own e.g. a `backorderLimit` field; the Orders module would only need to add it to the stock reservation condition.

_TODO_ – more limitations are added as the implementation progresses.

## Production readiness

_TODO_

## Testing

Tests are written at two seams, each scenario at the cheapest seam that proves it:

1. **Pricing module** (pure functions, no database) – all money maths: the worked example, GB vs IE VAT, coupon category rules, half-up rounding at exactly .5, odd prices, totals as sums of rounded lines.
2. **HTTP API** (Supertest + real Postgres test database) – customer identity, input validation, product availability per currency, stock, per-customer coupon lookup (expired / not found / in use / not applicable), and that the quote changes nothing in the database.

_TODO_ – order creation, payments, expiry, email and refund scenarios.

## AI-assisted development

_TODO_
