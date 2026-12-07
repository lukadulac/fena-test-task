# Spec: Worker, order expiry schedule and confirmation emails

Status: ready for implementation · Branch: `feature/worker` · Terms: see [`docs/glossary.md`](../glossary.md)

## Problem Statement

Payments already record that a confirmation email is owed (an outbox event and a pending notification), and the expiry routine already knows how to cancel unpaid orders – but nothing runs either of them. Paid customers never receive a confirmation, unpaid orders never expire, and the stock and coupons they reserved stay locked.

The brief is explicit about how this must work: emails must not delay payment, email failures must not change the payment or order status, temporary failures must be retried without losing notifications, and expiry must happen independently of the browser and of customer activity. All of this has to keep working with several worker instances, across restarts, and must be demonstrable locally.

## Solution

A separate **worker process** (same codebase as the API) runs background jobs on Redis + BullMQ:

1. Every **~15 s** it runs the expiry routine, so unpaid orders expire within seconds of their deadline – whether or not anyone has the shop open.
2. Every **~2 s** an **outbox relay** moves new "order paid" events from the database into a job queue.
3. An **email job** sends the confirmation: an HTML order summary with a PDF **demo invoice** attached, through Mailpit locally. Temporary failures are retried with exponential backoff; a permanently invalid mailbox is marked failed at once; a support script can re-send failed confirmations later. The notification status in the database guarantees a customer is not emailed twice by retries.
4. A local **Bull Board** dashboard shows queues, retries and failures, so the behaviour can be seen, not just read about.

The payment itself never waits for any of this: it was committed long before the worker picks the event up.

## User Stories

**Customer**

1. As a customer, I want a confirmation email after I pay, so that I have a record of my purchase.
2. As a customer, I want the email to list my products, quantities, discount, VAT and total, so that I can check what I paid for.
3. As a customer, I want amounts in the email shown in my currency (e.g. £227.98), so that they are easy to read.
4. As a customer, I want a PDF invoice attached, so that I can keep or print it.
5. As a customer, I want my payment confirmed immediately even if the email service is slow or down, so that checkout is never blocked by email.
6. As a customer, I want my order to stay paid even if the confirmation email fails, so that an email problem never cancels my purchase.
7. As a customer, I want to receive the confirmation even if the email service had a short outage, so that I am not left without it.
8. As a customer, I don't want to receive the same confirmation several times because of retries, so that my inbox stays clean.
9. As a customer who didn't pay in time, I want my order cancelled within seconds of the deadline even if I closed the browser, so that expiry does not depend on me.
10. As another customer, I want the last Monitor to become available again shortly after an unpaid order expires, so that I can buy it.

**Shop, support and operations**

11. As the shop, I want expiry to run on a schedule independent of API requests, so that it works with no traffic at all.
12. As the shop, I want each scheduled job to run once per tick even with several workers, so that work is not duplicated.
13. As the shop, I want scheduled jobs to survive worker restarts, so that a deploy does not stop expiry or emails.
14. As the shop, I want "order paid" events that were committed while Redis was down to be sent later, so that no confirmation is lost.
15. As the shop, I want each outbox event published to the queue only once, so that one payment produces one email job.
16. As the shop, I want temporary email failures retried with increasing delays, so that a short outage heals itself without hammering the provider.
17. As the shop, I want a permanently invalid mailbox to fail at once instead of being retried, so that we don't waste attempts on an address that cannot work.
18. As the shop, I want every attempt and the last error stored on the notification, so that support can see what happened.
19. As support, I want to re-send all failed confirmations with one command after fixing the cause, so that customers still get their email.
20. As the shop, I want a confirmation that was sent never to be sent again by a retry, so that customers don't get duplicates in normal operation.
21. As the shop, I accept a rare duplicate if a worker crashes right after sending, so that no confirmation is ever lost (at-least-once delivery).
22. As an operator, I want a dashboard listing queues, waiting, completed and failed jobs with their errors, so that I can see the background work.
23. As an operator, I don't want that dashboard exposed on the public API, so that customers cannot reach an admin tool.
24. As an operator, I want the worker to finish running jobs before it stops, so that a shutdown does not cut an email in half.
25. As a reviewer, I want to inject email failures with a setting, so that I can watch retries happen locally.
26. As a developer, I want job logic in plain functions with the mailer behind an interface, so that it can be tested fast without Redis.
27. As a developer, I want one end-to-end test with real Redis, BullMQ and Mailpit, so that the whole path is proven once.

## Implementation Decisions

**Modules**

- **Worker entrypoint (extended).** Registers the queues, job schedulers and BullMQ workers, starts Bull Board, and closes everything on SIGTERM/SIGINT (running jobs finish first).
- **Queues module (new).** Queue names, the BullMQ connection (from `REDIS_URL`) and a queue prefix (`QUEUE_PREFIX`, default `fena`; tests use their own prefix so they never touch development queues). Two queues:
  - `maintenance` – scheduled jobs `expire-orders` (every 15 s) and `relay-outbox` (every 2 s), registered with BullMQ job schedulers (upsert, so restarts and several workers keep exactly one schedule; BullMQ runs each tick once).
  - `emails` – `send-order-confirmation` jobs.
- **Outbox relay (new).** `relayOutboxEvents(publish)`: in one transaction, claims up to 100 unpublished events (`FOR UPDATE SKIP LOCKED`, oldest first), publishes each to its queue, sets `publishedAt`. `ORDER_PAID` → `emails` job with **`jobId` = event id**, 5 attempts, exponential backoff. Returns the number published. If the commit fails after publishing, the next run publishes again; the `jobId` prevents a duplicate job, and the notification status prevents a duplicate email.
- **Confirmation email job (new).** `sendOrderConfirmation(orderId, attempt)`, attempt = which try this is and how many are allowed:
  1. Load the `ORDER_CONFIRMATION` notification. Already `SENT` → do nothing.
  2. Load the order (snapshot lines and totals) and the customer.
  3. Render the email and the PDF; send through the email provider.
  4. Success → `SENT`, `sentAt`, `attempts + 1`, `lastError = null`.
  5. Failure → `attempts + 1`, `lastError`. **Permanent** (SMTP `5xx`, e.g. `550 mailbox does not exist`) → `FAILED` and an unrecoverable error, so BullMQ stops retrying. **Temporary** (anything else: connection, timeout, `4xx`, simulated outage) → rethrow so BullMQ retries; on the **last** attempt → `FAILED`.
- **Email provider (new).** Interface `EmailProvider { send(message) }`; `SmtpEmailProvider` with nodemailer to `SMTP_HOST:SMTP_PORT` (Mailpit). Before sending it fails with a temporary "simulated email outage" error with probability `EMAIL_FAILURE_RATE`. One instance, replaceable in tests.
- **Email and invoice rendering (new).** Pure functions from an order (with lines and customer) to `{ subject, html }` and to a PDF buffer (`pdfkit`). Amounts formatted only here with `Intl.NumberFormat` (`en-GB` / `en-IE`) from integer minor units.
- **Re-drive script (new).** `pnpm --filter @fena/backend redrive:emails`: every `FAILED` confirmation → `PENDING` and a new `emails` job (new job id, so it is not deduplicated against the old failed job). Prints how many were re-queued.
- **Bull Board (new).** In the worker process, `http://localhost:3001/queues` (`WORKER_DASHBOARD_PORT`, default 3001). Not on the API.
- **Configuration (extended).** `QUEUE_PREFIX`, `WORKER_DASHBOARD_PORT`, `EMAIL_RETRY_BASE_DELAY_MS` (default 5000; tests use a few ms); existing `REDIS_URL`, `SMTP_*`, `EMAIL_FROM`, `EMAIL_FAILURE_RATE`.
- **New libraries** (explained when added): `bullmq`, `nodemailer`, `pdfkit`, `@bull-board/api`, `@bull-board/express` (+ type packages).
- **No schema change.** `OutboxEvent.publishedAt`, `Notification.status / attempts / lastError / sentAt` already exist.

**Retry policy**

| Failure | Behaviour |
|---|---|
| Temporary (connection, timeout, SMTP `4xx`, simulated) | Up to **5 attempts**, exponential backoff from 5 s: waits 5, 10, 20, 40 s. After the 5th → `FAILED` |
| Permanent (SMTP `5xx`, invalid mailbox) | No retry, `FAILED` at once with the reason |
| `FAILED` | Stays in the database and as a failed job in BullMQ; support fixes the cause (e.g. the customer's address, owned by customer management) and runs the re-drive script |

**Delivery guarantee: at-least-once (agreed).** Send first, then mark `SENT`. A crash between the two re-runs the job and sends a duplicate; the opposite order could lose a confirmation, which the brief forbids. In production the duplicate risk is reduced by passing the notification id as an idempotency key / `Message-ID` to the email provider.

**Email content (agreed)**

- From `Fena Demo Shop <orders@fena-shop.local>` (`EMAIL_FROM`), to the customer's email, subject `Order #12 confirmed`.
- HTML body: greeting with the customer's name; table of lines (product, quantity, unit price, discount, VAT, total); coupon; VAT rate; order total in the order currency; payment date; "The invoice is attached."
- Attachment `invoice-DEMO-12.pdf`: heading **"DEMO INVOICE – not a VAT invoice"**; seller `Fena Demo Shop Ltd, 1 Demo Street, London, VAT no. GB000000000 (demo)`; invoice number `DEMO-12`, date = payment date; buyer name, email, delivery country; the same lines and totals.

**Scheduling and scale**

- Job schedulers live in Redis, so they survive restarts; with several workers BullMQ hands each tick to one worker.
- The expiry routine and the relay are themselves safe to run concurrently (`SKIP LOCKED`, conditional updates), so even an overlapping run is harmless.
- API and worker scale independently; a slow email provider only fills the `emails` queue and never slows the API.

## Testing Decisions

A good test checks behaviour visible from outside the seam: the return value and database state of a job function, the message handed to the email provider, or – end to end – the order status and what Mailpit received. No assertions on internal calls.

**Seam 1 – job functions, called directly** (real `fena_test` database, email provider replaced in the test). Prior art: the expiry tests.

- Relay: an `ORDER_PAID` event is published once with `jobId` = event id and gets `publishedAt`; a second run publishes nothing; already published events are ignored; returns the count.
- Email job: success sends exactly one message (to the customer, subject `Order #1 confirmed`) and marks `SENT` with `sentAt` and `attempts = 1`; an already `SENT` notification sends nothing; a temporary failure increments `attempts`, stores `lastError`, rethrows and leaves `PENDING`; the same failure on the last attempt marks `FAILED`; a `550` failure marks `FAILED` at once and is unrecoverable.
- Content: HTML contains the order number, product names, VAT and the formatted total (e.g. Aoife's worked example `€1,035.22`); exactly one PDF attachment named `invoice-DEMO-1.pdf` whose bytes start with `%PDF`.
- Re-drive: `FAILED` confirmations become `PENDING` and are queued again; `SENT` ones are untouched.

**Seam 2 – end to end** (real Redis with a test queue prefix, real BullMQ workers started by the test, real Mailpit, short backoff).

- A customer pays while the email provider fails the first two times: the payment response is `PAID` immediately; the relay and email workers run; Mailpit ends up with **exactly one** confirmation for that order; the notification is `SENT` with `attempts = 3`; the order is still `PAID` / `CONFIRMED` throughout.
- The email provider always fails temporarily: after 5 attempts the notification is `FAILED` and the order is still `PAID` – email failure never touches payment.

**Not tested automatically:** Bull Board UI (manual demo), the `EMAIL_FAILURE_RATE` randomness (manual demo only – tests must be deterministic), the 15 s / 2 s timing itself (the schedulers are configuration; the jobs they call are tested).

## Out of Scope

- Refund processing and the refund endpoint (next task; the relay will then also handle `REFUND_REQUESTED`).
- Frontend screens.
- Real email provider, bounce webhooks, authentication for Bull Board (production notes only).
- Legal VAT invoices (gap-free invoice numbering, real seller data).
- Metrics and alerting (production notes).

## Further Notes

- **README updates:** Setup (worker, Bull Board URL, Mailpit URL, `EMAIL_FAILURE_RATE` demo), Technical decisions (relay as a 2 s scheduler with `SKIP LOCKED` + `jobId` dedupe, permanent vs temporary email failures, at-least-once, Bull Board in the worker, queue prefix), Business assumptions (email content, demo invoice), Limitations (rare duplicate email on crash, Bull Board without auth), Production readiness (bounce webhooks, provider idempotency key, Bull Board behind VPN/SSO, metrics/alerts on failed jobs and expiry failures), Testing.
- With the expiry schedule in place, the order-creation review finding ("reservations are never released") is fully closed: the remaining gap is one sweep cycle.
- Glossary terms introduced here: Worker, Job scheduler, Outbox relay, Re-drive, Temporary / permanent email failure, At-least-once delivery, Bull Board.

## Changes after code review

- The whole email job is inside one error handler: a failure before sending (loading the order, rendering the PDF) is recorded and retried like a send failure.
- Re-drive also takes `PENDING` confirmations older than 15 minutes (stuck: even recording the failure failed). It sets `FAILED → PENDING` first and queues second; if queueing fails the status goes back to `FAILED`.
- The relay publishes each event on its own; an event that cannot be published is logged and skipped instead of rolling back the batch.
- Queues and workers log `error` events with their name; SMTP timeouts 10 s (connection, greeting) and 20 s (socket); the attempt number comes from `attemptsMade + 1`.
- Bull Board: a taken port is logged and the worker keeps running without the dashboard.
- Demo invoice: long product names wrap, and the table continues on a new page with the header repeated.
