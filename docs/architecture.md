# Architecture

High-level production architecture of the Orders module, what this repository implements, what it simulates, and what production would add. The picture in the README ([`architecture.svg`](architecture.svg)) shows the same thing; the Mermaid version below is the editable source.

```mermaid
flowchart LR
    browser["Browser<br/>React SPA · cart in localStorage"]
    cdn["CDN / static hosting<br/>(production)"]
    lb["Load balancer<br/>(production)"]

    subgraph compute["Stateless processes – scale horizontally"]
        api["API × N<br/>Express 5 · Zod · services"]
        worker["Worker × N<br/>same codebase, separate process<br/>expiry 15 s · outbox relay 2 s<br/>emails · refunds · Bull Board"]
    end

    pg[("PostgreSQL<br/>single source of truth<br/>orders · stock · coupons<br/>attempts · outbox · notifications")]
    redis[("Redis + BullMQ<br/>queues · schedulers · retries")]
    pay["Payment provider<br/>(fake locally)"]
    mail["Email provider<br/>(Mailpit locally)"]
    obs["Metrics · logs · tracing · alerts<br/>(production)"]

    browser -->|"HTML · JS · CSS"| cdn
    browser -->|"/api · JSON"| lb --> api
    api -->|"transactions · conditional updates<br/>outbox row in the same transaction"| pg
    api -->|"charge"| pay
    pay -.->|"webhooks (production)"| lb
    worker -->|"claims rows with<br/>FOR UPDATE SKIP LOCKED"| pg
    worker <-->|"publish / consume jobs"| redis
    worker -->|"refund"| pay
    worker -->|"SMTP / API"| mail
    api -.-> obs
    worker -.-> obs
```

## What runs where

| Component | In this repository (local) | Simulated | Production |
|---|---|---|---|
| Web app | React 19 + Vite dev server (`pnpm dev`, :5173) | – | Static build on a CDN / object storage |
| API | Express 5, one process (`pnpm dev`, :3000), stateless | – | N instances behind a load balancer, autoscaled; secrets from a secret manager |
| Worker | Separate process, same codebase (started by `pnpm dev`, or alone with `pnpm dev:worker`); queues `maintenance`, `emails`, `refunds`; Bull Board on `127.0.0.1:3001` | – | N instances, scaled on queue depth independently of the API; Bull Board behind VPN / admin SSO |
| Database | PostgreSQL 16 in Docker (:5433), Prisma migrations, seed | – | Managed PostgreSQL (backups, point-in-time recovery, read replica if needed), migrations in CI/CD |
| Queues and schedules | Redis 7 in Docker + BullMQ (retries with backoff, repeatable jobs, failed-job retention) | – | Managed Redis with persistence |
| Payment provider | `PaymentProvider` interface | **`FakePaymentProvider`** – success / failure chosen by the button; `REFUND_FAILURE_RATE` injects refund failures | Real provider (e.g. Stripe): payment intents, signed webhooks, idempotency keys |
| Email provider | nodemailer over SMTP, HTML + PDF "DEMO INVOICE" | **Mailpit** catches every email (UI :8025); `EMAIL_FAILURE_RATE` injects failures | SES / SendGrid / Postmark with bounce and complaint webhooks |
| Identity | `X-Customer-Email` header, "Who's shopping?" screen | **No authentication** (out of scope) | Real authentication; the customer comes from the session, not a header |
| Observability | Console logs, Bull Board | – | Metrics, structured logs, tracing, alerts (failed jobs, outbox older than a minute, refunds stuck in `REFUND_PENDING`, failed expiries) |

## Main flows

1. **Place order** – the API re-prices the cart and, in **one transaction**, reserves stock with a conditional update per line (`inStock >= qty` or backorder allowed, rows locked in product-id order), creates the order with a price/VAT/coupon snapshot and reserves the coupon (`reservedByOrderId IS NULL`). Two customers buying the last item → exactly one succeeds.
2. **Pay** – the API locks the order row, checks `PENDING` and `expiresAt > now()` on the database clock, calls the payment provider, records the attempt; on success it writes `PAID`, uses up the coupon, counts the order **and writes an outbox row in the same transaction**. The response returns immediately – the email is not part of the request.
3. **Confirmation email** – the worker's outbox relay (every 2 s) claims unpublished outbox rows with `FOR UPDATE SKIP LOCKED` and publishes one job per event (job id = event id, so no duplicates). The email job sends via the provider and marks the notification `SENT`; temporary failures are retried 5 times with exponential backoff, permanent ones (SMTP 5xx) are marked `FAILED` and can be re-driven. Email failures never touch the order or payment status.
4. **Expiry** – a repeatable job (every 15 s, runs once across all workers) expires `PENDING` orders past `expiresAt`, one short transaction per order, skipping orders locked by a payment in progress; stock and coupon are released, the abandoned counter is incremented. It depends only on the database, not on the browser or the customer.
5. **Refund** – the API moves `PAID → REFUND_PENDING` and writes a `REFUND_REQUESTED` outbox row (`202 Accepted`); the relay publishes a refund job; the worker locks the order, calls the provider's refund, writes `REFUNDED`, returns stock, decrements the completed counter and queues the refund email – through the same outbox → queue path.

## Multiple instances, restarts and failures

| Situation | What happens |
|---|---|
| Several API instances | Stateless; every invariant is a conditional update or a row lock in PostgreSQL, so instances never need to coordinate. |
| Several workers | Outbox and expiry claim rows with `SKIP LOCKED`; BullMQ hands each job to one worker; schedulers are registered idempotently, so a schedule runs once, not once per worker. |
| Payment and expiry at the same moment | The payment locks the order; the expiry sweep skips locked rows; the deadline is compared with the database clock in both. Payment wins or the order expires – never both. |
| Double click on "Pay" / "Request refund" | Buttons are disabled while the request runs; on the server the second request finds the order no longer in the expected status and is rejected (`422`), so nothing is charged or refunded twice. |
| Double click on "Place order" | The button is disabled while the request runs. The server has no idempotency key yet, so two requests that both arrive would create two orders (each reserving its own stock; the coupon can only be in one). Production adds an `Idempotency-Key` header – see Production readiness. |
| Redis or the worker is down when an order is paid | The payment still succeeds; the email is an outbox row in PostgreSQL and is sent when the relay runs again. Nothing is lost. |
| A worker crashes mid-job | BullMQ re-runs the job; the email job checks `SENT` first and the refund job checks `REFUND_PENDING` under a row lock, so re-runs are safe. |
| The database is busy (lock timeout, deadlock) | `503 TRY_AGAIN` with `Retry-After: 1`; the UI says "Busy – please try again. Nothing was changed." |
| The browser is closed during the 10-minute window | Irrelevant: the deadline lives in the database and the sweep expires the order. |

## Growth

- **More traffic:** add API instances; PostgreSQL is the limit – connection pooling (PgBouncer) and read replicas for lists come first.
- **More background work:** add workers or split queues onto dedicated workers (e.g. emails vs refunds) – they are already separate queues.
- **Real providers:** payment becomes asynchronous (payment intent + webhook running the same `PENDING → PAID` transition); the outbox already decouples side effects from requests.
- **New side effects** (invoicing, analytics, stock sync): a new outbox event type and a job – no change to the request path.
