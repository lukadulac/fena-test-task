# Fena – Orders Module

The Orders module for an existing e-commerce project: order creation with coupons and VAT, simulated payments with a 10-minute window that expires on its own, confirmation emails that never delay or break a payment, asynchronous full refunds, and order management – as a React app, a stateless API and a separate background worker.

Correctness under concurrency is enforced in PostgreSQL transactions; work that must not depend on the browser (expiry, emails, refunds) runs in the worker; see [Testing](#testing) for how both are proven.

Details live in [`docs/`](docs/): [architecture](docs/architecture.md) · [decisions](docs/decisions.md) · [business assumptions](docs/business-assumptions.md) · [testing](docs/testing.md) · [limitations and production](docs/limitations-and-production.md) · [AI-assisted development](docs/ai-assisted-development.md) · [reference: demo data and API](docs/reference.md) · [specs](docs/specs/)

## Quick start

Requirements: Node 22.12+ (`.nvmrc`), pnpm 10 (`npm i -g pnpm@10`), Docker with Compose (Docker Desktop or Docker Engine) running. **Run every command from the repository root.**

```bash
cp .env.example .env
pnpm install
pnpm infra:up        # PostgreSQL, Redis, Mailpit + migrations and demo data
pnpm dev             # API :3000 + web app http://localhost:5173 + worker (expiry, emails, refunds)
                     # Bull Board http://localhost:3001/queues · Mailpit http://localhost:8025
```

## Demo walkthrough

1. **Who's shopping?** – pick **Aoife** under "Demo customers" (no password; a reviewer convenience).
2. **Catalog** – EUR prices including Irish VAT; the Monitor shows "Only 1 left", the Keyboard "Out of stock", the Bookshelf "Not available in your region". Add **Oak Dining Table** and **Noise-Cancelling Headphones**.
3. **Cart** – click `HOME15`: the discount applies to the table only, total **€1,035.22** ([worked example](docs/reference.md)). `TECH20` is expired.
4. **Place order** → countdown → **Simulate failed payment**, then **Simulate successful payment**.
5. **Mailpit** – the confirmation with a PDF "DEMO INVOICE" arrives a few seconds later.
6. **My orders → View → Request refund** – "Refund in progress" turns "Refunded" by itself; the refund email arrives.

Also worth trying: the last Monitor from two browser windows (only one order succeeds), expiry with `PAYMENT_WINDOW_MINUTES=1`, stopping the worker before paying (the email still arrives once it restarts), retries with `EMAIL_FAILURE_RATE=0.5`, and the mobile layout at 390 px. Demo customers, products and settings: [docs/reference.md](docs/reference.md).

## Requirements coverage

| Requirement | Implementation | Proven by |
|---|---|---|
| **Order creation** – known email, products and quantities, eligible coupon, GB/IE, VAT of the delivery country, review | Server-side pricing behind a read-only quote; "Place order" re-prices and, in one transaction, reserves stock and coupon and snapshots prices | `pricing.test.ts`, `quote.http.test.ts`, `place-order.http.test.ts`, `concurrent-orders.http.test.ts` |
| **Payments** – simulated success and failure | The order row is locked, status and deadline checked on the database clock, every attempt recorded | `payments.http.test.ts` (retry, double click → one charge) |
| **Expiry after 10 minutes, without the browser** | Worker sweep every 15 s; a late payment is refused | `expiry.test.ts`, `payment-vs-expiry.test.ts` |
| **Confirmation email** – no delay, no effect on the payment, retries without loss | Transactional outbox → relay → email job (5 retries, backoff), status per notification | `outbox-relay.test.ts`, `email-end-to-end.test.ts` |
| **Full refund**, simulated | `PAID → REFUND_PENDING` → worker → `REFUNDED`, stock returned, refund email | `refunds.http.test.ts`, `process-refund.test.ts` |
| **Order management** – list, details, statuses, actions | Both statuses, a timeline and only the actions the server allows | `order-list.http.test.ts`, `order-details.http.test.ts`, Playwright |
| **Production-minded architecture** | Stateless API, separate worker, PostgreSQL as the only state | [docs/architecture.md](docs/architecture.md) |

## Architecture

![Production architecture](docs/architecture.svg)

- **API** (Express, stateless, N instances) validates input and runs the business services; every invariant – stock, coupon, status transitions, the payment deadline – is a transaction in **PostgreSQL**, the single source of truth.
- **Worker** (same codebase, separate process, N instances) runs the expiry sweep, the outbox relay, emails and refunds through **Redis + BullMQ**.
- **Simulated locally:** payment provider (a fake behind an interface) and email provider (Mailpit). **Production only:** load balancer, CDN, managed PostgreSQL and Redis, real providers with webhooks, observability.

Flows, failure handling and what runs where: [docs/architecture.md](docs/architecture.md).

## Key technical decisions

**Technology:** PostgreSQL for transactions, row locks and `SKIP LOCKED`; Prisma for typed queries and reviewable SQL migrations; Express 5 + Zod for a small API with validated input and schemas shared with the frontend; Redis + BullMQ for retries and schedules across workers; React + TanStack Query for caching and polling with a thin UI; Vitest, Supertest and Playwright for tests. Reasons for each: [docs/decisions.md](docs/decisions.md#technology-choices).

| Decision | Why | Trade-off |
|---|---|---|
| **Every change is a conditional update in PostgreSQL** (stock only if `inStock >= qty`, coupon only if not reserved, `PENDING → PAID` only before the deadline) | Correct across many API instances without application locks | Logic partly in SQL, so tested against a real database |
| **"Place order" = quote as pre-check + one transaction**, rows locked in one global order | Review and order share the pricing code; no overselling, no deadlocks | Busy database → `503 TRY_AGAIN` |
| **Payment: lock, check, charge, record in one transaction** | A second "Pay" or the expiry sweep waits and sees the new status | Provider call inside a transaction – fine with the fake; a real provider needs webhooks |
| **Transactional outbox** for emails and refunds | The payment never waits for email; nothing is lost if Redis or the worker is down | At-least-once delivery |
| **Separate worker with Redis + BullMQ**, expiry as a 15 s sweep | Work independent of requests; scales separately; runs once across workers | One more process and service to run |
| **Money only on the server**, minor units, discount before VAT, per-line half-up rounding, price snapshot | One implementation; the UI cannot show a different total | One request per cart change |
| **The server decides the UI's actions** (`actions`, `serverTime`) | Rules in one place; a wrong device clock does not matter | The UI cannot offer what the server does not return |

All decisions with reasons and trade-offs: [docs/decisions.md](docs/decisions.md).

## Business assumptions

- The customer identifies with an email (no password); currency comes from `orderCurrency`, VAT from `deliveryCountry` (GB 20 %, IE 23 %).
- Discount before VAT; discount and VAT rounded per line, half-up.
- One coupon per order, looked up per customer; reserved at "Place order", released on expiry, used up on payment, not returned after a refund.
- The order reserves stock and coupon for 10 minutes; a failed payment can be retried within that time.
- Refunds are full only, with no time limit; stock is returned.

Full list: [docs/business-assumptions.md](docs/business-assumptions.md).

## Testing

| Layer | What it proves |
|---|---|
| Pricing (pure functions) | Worked example, GB/IE VAT, category coupons, rounding |
| HTTP API + real PostgreSQL | Orders, coupons, payments, refunds; every rejection leaves the database unchanged |
| Concurrency with held row locks | Last item, one coupon in one order, payment vs. expiry, two workers refund once |
| Worker jobs + Redis + Mailpit | Outbox relay, retries, an email that fails twice arrives exactly once |
| Frontend modules | Cart rules, countdown on the server clock, refund polling |
| Browser (Playwright) | The main flow from customer choice to a paid order |

Mutation checks – removing a lock or condition, or breaking a frontend rule on purpose – make the tests fail.

```bash
pnpm test            # backend + frontend; needs `pnpm infra:up`, uses the separate fena_test database
pnpm test:e2e        # Playwright; once: pnpm --filter @fena/e2e exec playwright install chromium
                     # do not run it at the same time as `pnpm test` (both reset fena_test)
```

Details: [docs/testing.md](docs/testing.md).

## Limitations

- Identity is an email header, not authentication (out of scope).
- "Place order" has no server-side idempotency key: two requests that both arrive create two orders.
- The payment provider is called inside the database transaction – safe with the fake only.
- Expired orders are released within one sweep (~15 s) after the deadline; payment is refused meanwhile.
- Email delivery is at-least-once; a failed refund waits for `pnpm redrive:refunds`.

All limitations: [docs/limitations-and-production.md](docs/limitations-and-production.md).

## Production readiness

- Real payment provider, asynchronous with signed webhooks and idempotency keys; real email provider with bounce webhooks.
- Several API and worker instances behind a load balancer, autoscaled separately; the web app on a CDN.
- Managed PostgreSQL and Redis; CI/CD with tests and migrations; secrets from a secret manager.
- Real authentication, rate limiting, Bull Board behind admin SSO; metrics and alerts on failed jobs and stale outbox events.

Details: [docs/limitations-and-production.md](docs/limitations-and-production.md).

## AI-assisted development

Built with **Claude Code** as a pair programmer; I made the business and design decisions, reviewed every change. The working agreement lives in [`CLAUDE.md`](CLAUDE.md): communicate in English, code and docs in English, explain the approach before larger changes, no silent new libraries, report only checks that were actually run, and the developer commits.

**Process:** grilling → spec → tickets → implementation → verification → AI review → mutation check → I commit. The AI interviewed me about unclear rules, my answers became [specs](docs/specs/) and vertical tickets with acceptance criteria, and every ticket ended with real test output.

**Examples** (prompts quoted in short form):

- **Analysing requirements.** The AI asked whether the coupon of a refunded order should be returned; I decided it stays used, which became a spec story and a test.
- **Researching a solution.** *"The confirmation email must never delay the payment and must not be lost if Redis is down – what are the options?"* The AI compared publishing from the API, PostgreSQL `LISTEN/NOTIFY` and a transactional outbox; we chose the outbox and accepted up to 2 s of delay.
- **Reviewing and validating.** *"How did you write these tests – based on the existing code so they pass, or to really test a feature?"* led to a mutation check: 25 deliberate bugs, one surviving case, and one test strengthened.
- **Correcting issues.** *"No emails arrive in Mailpit."* The AI checked the outbox table instead of changing code and found the worker was not running.

Process in detail and all examples: [docs/ai-assisted-development.md](docs/ai-assisted-development.md).
