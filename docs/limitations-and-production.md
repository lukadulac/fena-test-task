# Limitations and production readiness

The full lists. A summary is in the README: [Limitations](../README.md#limitations) · [Production readiness](../README.md#production-readiness).

## Limitations

- **The whole test suite needs Docker**, including the pure pricing unit tests, because the test setup migrates the test database before any file runs. Splitting unit and integration tests into separate Vitest projects would let unit tests run without a database.
- **No cap on backorders.** A product with `allowSellingWhenOutOfStock` can be ordered without limit. In a real shop the product team would own e.g. a `backorderLimit` field; the Orders module would only need to add it to the stock reservation condition.

- **Prices are taken from the pre-check.** If a product price changed in the milliseconds between the quote pre-check and the transaction, the order keeps the earlier price. Product management is out of scope, so prices do not change in this system.
- **Reservations of unpaid orders are released within one sweep cycle** (~15 s) after `expiresAt`; during that time the coupon is still reported as "in use" and payment is already refused.
- **A confirmation email can rarely be sent twice** (at-least-once, see [decisions](decisions.md)).
- **Bull Board has no authentication**; it listens on localhost only.
- **The demo invoice is not a legal VAT invoice** (no gap-free invoice numbering, demo seller data).
- **Expiry failures are only logged.** An order whose expiry keeps failing (e.g. a bug) is retried on every run and logged each time; with 100 such orders the batch would stop making progress. Production would add a metric and an alert on failed expiries.
- **`expiresAt` is set from the API server's clock** while payment and expiry compare it with the database clock. With NTP-synchronised servers the difference is negligible.

- **A refund whose 5 attempts failed waits for support.** It stays `REFUND_PENDING` until `pnpm redrive:refunds` is run (or the job is retried in Bull Board); there is no automatic re-drive or alert.
- **No PDF credit note** for refunds; the refund email is a plain HTML summary.

- **Identity is an email in a header**, not authentication: anyone who knows a customer's email can act as that customer (out of scope by the brief). The "Demo customers" list exists only for reviewers.
- **"Place order" has no server-side idempotency.** The button is disabled while the request runs, but two requests that both reach the server create two orders. Payment and refund are protected by their status transitions.
- **The cart lives in one browser** (localStorage); it does not follow the customer to another device.
- **Status updates are polled, not pushed:** the refund page polls (2 s, then 10 s); the orders list refreshes on window focus. No WebSocket / SSE.
- **English UI with `en-GB` formats only**; no translations.
- **The browser test covers the main flow only** (order, coupon, failed and successful payment). Refunds and expiry are covered by the backend tests, not in the browser. `pnpm test` and `pnpm test:e2e` share the `fena_test` database and must not run at the same time.

## Production readiness

- **Email provider** (SES / SendGrid / Postmark) instead of Mailpit, with bounce and complaint **webhooks** marking notifications `FAILED`, and the notification id as idempotency key / `Message-ID`.
- **Bull Board behind VPN or admin SSO**; metrics and alerts on failed jobs, failed expiries, outbox events older than a minute and confirmations stuck in `PENDING`.
- **Re-drive as an admin action** instead of a script, for emails and refunds.
- **Refunds with a real provider:** call the provider's refund API with an **idempotency key** (the order id) outside the database transaction, then a short transaction records `REFUNDED`; the provider's refund webhook confirms it. Alert on orders `REFUND_PENDING` for longer than e.g. 15 minutes. A refund window and a credit note (legal document) would be added with the finance team.

- **Order list pagination:** cursor pagination on the order number (`GET /api/orders?cursor=1042` → `nextCursor`), so new orders don't shift pages and large histories stay fast.
- **Price-change check on "Place order":** the client sends the reviewed `expectedTotalMinor`; the server rejects with `409 PRICE_CHANGED` if it differs. Not needed while prices cannot change.
- **Idempotency keys** for "Place order" and "Pay" (see [decisions](decisions.md)).
- **Real payment provider:** payment becomes asynchronous. The API creates a payment intent with the provider (outside any database transaction) and returns; the provider confirms through a **webhook**, which runs the same conditional `PENDING → PAID` transition. A confirmation that arrives after the order expired triggers an automatic refund. Webhooks are verified by signature and are idempotent by provider reference. Every charge request carries an **`Idempotency-Key`** (e.g. the payment attempt id), so a retried request – after a timeout, a `503 TRY_AGAIN` or a double click – is recognised by the provider and never charges twice. Today the charge runs inside the database transaction (fine with the instant fake); with a real provider a transaction that times out *after* a successful charge would roll back the order while the money is taken, which is exactly what this design prevents.

**Deployment and operations**
- **Several API and worker instances** behind a load balancer, autoscaled separately (API on traffic, workers on queue depth); the web app as a static build on a CDN.
- **Managed PostgreSQL** (backups, point-in-time recovery, connection pooling such as PgBouncer) and **managed Redis** with persistence.
- **CI/CD:** typecheck, unit/integration tests, the Playwright test against an ephemeral environment, `prisma migrate deploy` before the new version starts; a build step for the backend instead of running TypeScript with `tsx`.
- **Secrets** (database, Redis, provider keys) from a secret manager, not `.env`.
- **Security:** real authentication instead of the `X-Customer-Email` header, rate limiting on `POST /orders`, `/payments` and `/refund`, CORS and security headers; Bull Board only for admins.
- **Health and graceful shutdown** are in place (`/api/health`, workers finish running jobs on `SIGTERM`); production adds readiness checks for the database and Redis.
