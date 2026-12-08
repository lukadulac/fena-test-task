# Spec: Refunds

Status: ready for implementation · Branch: `feature/refunds` · Terms: see [`docs/glossary.md`](../glossary.md)

## Problem Statement

A paid order already shows a "Request refund" action, but nothing happens behind it. The brief asks for a **full refund of a paid order, simulated, no partial refunds**. The refund must keep the same production qualities as payments and emails: it must not depend on the browser, must survive restarts and temporary provider outages, must not be processed twice, and must leave stock, coupons and customer counters consistent.

## Solution

The refund is **asynchronous**, in two steps:

1. **Request (API).** "Request refund" changes a paid order to `REFUND_PENDING` and writes a `REFUND_REQUESTED` outbox event, both in one transaction. The customer gets an answer at once.
2. **Processing (worker).** The outbox relay moves the event to a new `refunds` queue. The refund job locks the order, asks the fake payment provider to refund the full amount, and then, in the same transaction, marks the order `REFUNDED`, returns the stock, decrements `completedOrdersCount` and writes an `ORDER_REFUNDED` outbox event plus a pending refund notification. The relay turns that event into a **refund confirmation email** (HTML only), sent through the existing email pipeline with retries.

Temporary provider failures can be injected (`REFUND_FAILURE_RATE`) and are retried with exponential backoff. If every attempt fails, the order stays `REFUND_PENDING`: no money is lost and nothing is half-done. A support command (`pnpm redrive:refunds`) queues those refunds again, and `pnpm redrive:emails` now also covers refund emails.

## User Stories

**Customer**

1. As a customer, I want to request a full refund of a paid order, so that I get my money back.
2. As a customer, I want to see straight away that my refund is in progress, so that I know the request was accepted.
3. As a customer, I want the order to show "Refunded" once the money is returned, so that I know it is finished.
4. As a customer, I want an email when my refund is done, with the amount in my currency, so that I have a record of it.
5. As a customer, I want my refund to complete even if the payment provider is briefly unavailable, so that a short outage doesn't cancel my refund.
6. As a customer, I don't want to be refunded twice or receive the refund email twice because of a double click or retries.
7. As a customer, I want the "Request refund" action only on paid orders, so that I only see actions that make sense.
8. As a customer, I still want my order confirmation email even if I request a refund before it was sent, so that I have a record of the payment.

**Shop, support and operations**

9. As the shop, I want only full refunds, so that amounts always match the payment (no partial refunds).
10. As the shop, I want refunded stock returned, so that the products can be sold again.
11. As the shop, I want the coupon to stay used up after a refund, so that refunds don't hand out new discounts.
12. As the shop, I want `completedOrdersCount` decremented exactly once per refund, so that customer statistics stay correct.
13. As the shop, I want refund requests that were committed while Redis was down to be processed later, so that no refund is lost.
14. As the shop, I want a refund processed once even with several workers or a redelivered job, so that money is returned once.
15. As support, I want to re-queue refunds stuck in `REFUND_PENDING` with one command, so that customers get their money after an outage.
16. As support, I want failed refund emails re-sent by the existing re-drive command, so that there is one tool for emails.
17. As an operator, I want refund jobs, retries and failures visible in Bull Board, so that I can see the background work.
18. As a reviewer, I want to inject temporary refund failures by configuration, so that I can see retries happen.

## Implementation Decisions

**Modules**

- **Refund service (new, `refund.service.ts`).**
  - `requestRefund(customer, orderId)`: the API step.
  - `processRefund(orderId)`: the worker step. It returns `"REFUNDED"` or `"SKIPPED"`.
- **Payment provider (extended).**
  - New `refund({ orderId, providerReference, amountMinor, currency })` returning `{ refundReference: "fake_refund_…" }`.
  - `FakePaymentProvider` throws a temporary error ("Payment provider unavailable (simulated)") with probability `REFUND_FAILURE_RATE`.
- **Queues (extended).**
  - New queue `refunds` with job `process-refund`: 5 attempts, exponential backoff from `REFUND_RETRY_BASE_DELAY_MS`, failed jobs kept.
  - New email job `send-refund-confirmation` on the `emails` queue.
  - `publishOutboxEvent` handles `REFUND_REQUESTED` → refund job and `ORDER_REFUNDED` → refund email job. In both cases `jobId` = the outbox event id.
- **Worker (extended).** A refunds worker next to the maintenance and email workers.
- **Email job (generalised).** One send routine for both notification types. A renderer is chosen per type: the confirmation is HTML + PDF, the refund is HTML only. Notification status, attempts, permanent-vs-temporary handling and the last-attempt rule are unchanged.
- **Refund email (new renderer).**
  - Subject: "Refund for order #12".
  - Body: the refunded amount in the customer's currency, the lines with quantities, the totals, and a note that the coupon (if any) was used and is not returned.
  - No PDF. A credit note is a legal document and is listed as a future improvement.
- **Re-drive (extended).**
  - `redrive:emails` also takes `REFUND_CONFIRMATION` notifications.
  - New `redrive:refunds` takes orders `REFUND_PENDING` with `refundRequestedAt` older than 15 minutes and queues a refund job with a new job id. This is safe because the refund job is idempotent.
- **Order details (extended).**
  - New fields `refundRequestedAt`, `refundedAt` and `refundEmail`. `refundEmail` has the same shape as `confirmationEmail` and is `null` until refunded.
  - `confirmationEmail` is unchanged.
- **Domain errors (extended).** `ORDER_NOT_REFUNDABLE` (422).
- **Configuration (extended).** Both new variables are validated at startup and added to `.env.example`:
  - `REFUND_FAILURE_RATE`: 0–1, default 0.
  - `REFUND_RETRY_BASE_DELAY_MS`: default 5000.
- **Schema change (small migration).** New `OutboxEventType` value `ORDER_REFUNDED`. The notification type `REFUND_CONFIRMATION` is a string, so it needs no migration. All order refund fields already exist.

**API contract**

`POST /api/orders/:id/refund` (header `X-Customer-Email`, no body)

| Situation | Response |
|---|---|
| Paid order | `202` + `OrderDetails` (`REFUND_PENDING` / `CONFIRMED`, `refundRequestedAt`, `actions: []`) |
| Pending, expired, refund pending or refunded | `422 ORDER_NOT_REFUNDABLE`: "Order #12 cannot be refunded" |
| Another customer's or unknown order | `404 ORDER_NOT_FOUND` |

- `202 Accepted`: the request is recorded, but the money is returned later by the worker.
- The amount is always the order's `totalMinor`. The client never sends an amount.

**Statuses**

| Moment | Payment status | Order status |
|---|---|---|
| Paid | `PAID` | `CONFIRMED` |
| Refund requested | `REFUND_PENDING` | `CONFIRMED` |
| Refund done | `REFUNDED` | `REFUNDED` |

**Request transaction**

1. Lock the order row for this customer (`SELECT … FOR UPDATE`). If it is not found → `ORDER_NOT_FOUND`.
2. If it is not `PAID` → `ORDER_NOT_REFUNDABLE`.
3. Conditional update `PAID → REFUND_PENDING`, with `refundRequestedAt = now()`.
4. Insert `OutboxEvent { type: REFUND_REQUESTED }`.

A double click or two tabs: the second request waits for the lock, then sees `REFUND_PENDING` and gets `ORDER_NOT_REFUNDABLE`. The result is one outbox event and one refund.

**Refund job transaction.** Agreed: the provider is called inside the transaction after the lock, the same pattern as payment.

1. Lock the order row. If it is not `REFUND_PENDING` (already refunded, or a redelivered or re-driven job) → `SKIPPED`, and nothing is called.
2. Call `provider.refund` with the full `totalMinor`, the currency and the `providerReference` of the `SUCCEEDED` payment attempt. If it throws, the transaction rolls back and the order stays `REFUND_PENDING`. BullMQ retries with backoff.
3. Then everything in the same transaction:
   - `REFUND_PENDING → REFUNDED`, `CONFIRMED → REFUNDED`, `refundedAt = now()`, `refundReference`.
   - Stock returned for every line (`inStock + quantity`), in product-id order. This includes backorder products, whose stock moves back towards 0.
   - `completedOrdersCount − 1`.
   - The coupon is untouched: it stays used up and linked to the order.
   - Insert `OutboxEvent { type: ORDER_REFUNDED }` and `Notification { type: REFUND_CONFIRMATION, status: PENDING }`.
4. The global lock order is kept: order → products → customer.

- **Exhausted retries:** after 5 failed attempts the order stays `REFUND_PENDING` and the job is kept as failed in Bull Board. Support runs `redrive:refunds`. There is no extra status and no attempts table for refunds; the errors are in the job history and the logs.
- **Trade-off:** a provider call inside a database transaction, as with payment. With a real provider the README describes the production approach: an idempotency key (the order id) on the refund call, a short transaction afterwards, and the provider's refund webhook.

**Business rules**

- **Full refunds only, with no time limit.** Assumption: a real shop would have a refund window, e.g. 14 or 30 days, but the brief names none.
- **Who can request:** only the customer who owns the order. There is no approval step by the shop.
- **Coupon:** it stays used up after a refund (already agreed).
- **Confirmation email:** it is still sent if the refund comes first, because the payment really happened.

**Frontend behaviour (for the frontend task)**

- "Request refund" opens a confirmation step ("Refund £227.98 for order #12?").
- After the request, the order shows "Refund in progress". "Refunded" appears once the worker has finished. The details page refetches while `REFUND_PENDING`.

## Testing Decisions

Behaviour is checked from outside the seam, and tests are named after the business scenario. Prior art: the `payments`, `expiry` and worker end-to-end tests.

**Seam 1: HTTP API** (Supertest + `fena_test`)

- **Refund a paid order:**
  - `202`, `REFUND_PENDING` / `CONFIRMED`, `refundRequestedAt` set, `actions: []`.
  - One `REFUND_REQUESTED` outbox event.
  - Stock, coupon and counters are not changed yet.
- **Not refundable:** a pending, expired, refund-pending or refunded order → `422 ORDER_NOT_REFUNDABLE`, and no outbox event is written.
- **Double click:** two concurrent requests → exactly one `202` and one `422`, and one outbox event.
- **Wrong order:** another customer's order → `404`; an unknown order → `404`.

**Seam 2: refund service, called directly** (`processRefund`)

- **Successful refund:**
  - The order is `REFUNDED` / `REFUNDED`, with `refundedAt` and a `fake_refund_…` reference.
  - Stock is returned: the Monitor goes back to 1, and the Sofa goes from −1 back to 0.
  - `completedOrdersCount − 1`.
  - The coupon is still `expired` and still linked to the order.
  - One `ORDER_REFUNDED` outbox event and one `PENDING` refund notification are written.
  - Order details show `refundEmail.status = "PENDING"`.
- **Idempotency:** running it twice → the second run returns `SKIPPED`, the provider is called once, and stock and counters change once.
- **Concurrent runs:** two runs at the same time → one refund.
- **Provider failure:** the provider throws (`vi.spyOn`) → the order stays `REFUND_PENDING`, and stock, counters and outbox are unchanged.
- **Wrong state:** an order that is not `REFUND_PENDING` → `SKIPPED`, and the provider is not called.

**Seam 3: worker end-to-end** (Redis + BullMQ + Mailpit, as in the existing e2e test)

- **Happy path:** pay → request refund → the relay → the refund job → `REFUNDED` → the refund email arrives in Mailpit with "Refund for order #N" and the amount.
- **Temporary failure:** the provider fails on the first attempt and succeeds on the retry → the order is `REFUNDED`, and one email is sent.

**Re-drive**

- `redrive:refunds` queues only `REFUND_PENDING` orders older than 15 minutes.
- `redrive:emails` picks up a `FAILED` refund notification.

## Out of Scope

- Partial refunds and refund of single lines.
- Refund approval by the shop, and refund reasons.
- A refund time limit.
- A PDF credit note.
- A real payment provider, refund webhooks and idempotency keys.
- A `REFUND_FAILED` status and a refund attempts table.
- Frontend screens (frontend task).

## Further Notes

- **README updates:**
  - Business assumptions: full refund only, no time limit, the owner can request it, there is no approval step, the coupon stays used, stock is returned, completed −1, a refund email is sent, and the confirmation is still sent if the refund comes first.
  - Technical decisions: an asynchronous refund through the outbox, a separate `refunds` queue, the provider called inside the transaction after the lock, an idempotent job, and an order that stays `REFUND_PENDING` when retries are exhausted.
  - Production readiness: an idempotency key, provider webhooks, a credit note, and alerts on old `REFUND_PENDING` orders.
  - Demo: `REFUND_FAILURE_RATE=0.5`.
- **Glossary terms introduced here:** Refund request, Refund job, Refund confirmation email, Refund reference.
