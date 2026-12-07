# Spec: Payments and order expiry

Status: ready for implementation · Branch: `feature/payments` · Terms: see [`docs/glossary.md`](../glossary.md)

## Problem Statement

A customer can place an order, but cannot pay for it. Nothing turns an unpaid order into an expired one, so the stock and coupon it reserved stay locked forever: the last Monitor can never be sold to anyone else, and the customer's coupon is reported as "in use" indefinitely.

Payment and expiry also compete for the same order. A customer may click "Pay" in the very last moment while the system is expiring the order. Without a clear rule, the customer could be charged for an order that was just cancelled, or an order could be both paid and have its stock returned. A double click on "Pay" must never charge twice. And a successful payment has to lead to a confirmation email without making the customer wait for it and without any risk that the email is forgotten.

## Solution

1. On the payment screen the customer simulates a successful or a failed payment. The server charges the order total through a fake payment provider.
2. A **successful** payment immediately confirms the order: it becomes paid and confirmed, the coupon is used up, and the customer sees a short "Payment confirmed – your order details will be sent to your email" screen. In the same step the system records that a confirmation email is owed; sending it is done in the background later (worker task).
3. A **failed** payment is shown on the site only ("Payment failed: Card declined"). The order stays awaiting payment and the customer can try again until the deadline. No email is sent.
4. Paying after the deadline, paying an already paid order, or double-clicking "Pay" is rejected with a clear message and never charges.
5. Every order not paid within the payment window is **expired** by a background routine: it becomes expired / cancelled, its stock and coupon are released, and the customer's abandoned-orders count goes up. The routine is safe to run on many workers at once and never conflicts with a payment in progress.
6. The payment window is 10 minutes by default and configurable, so a reviewer can see expiry in a one-minute demo.

## User Stories

**Paying**

1. As a customer, I want to pay for my order from the payment screen, so that my order is confirmed.
2. As a customer, I want to simulate a successful payment, so that I can see the confirmed order.
3. As a customer, I want to simulate a failed payment, so that I can see what happens when my card is declined.
4. As a customer, I want to be charged exactly the order total shown to me, so that the amount cannot be changed by the browser.
5. As a customer, I want a clear on-site message when my payment fails, including the reason, so that I know what went wrong.
6. As a customer, I want my order to stay open after a failed payment, so that I can try again.
7. As a customer, I want to retry payment as often as I like until the deadline, so that one declined attempt doesn't cost me the order.
8. As a customer, I want to see every payment attempt with its time and result, so that I understand the history of my order.
9. As a customer, I want a short confirmation screen after a successful payment saying my order details will be emailed to me, so that I know the purchase is done.
10. As a customer, I want the payment to complete immediately, without waiting for the email, so that checkout feels fast.
11. As a customer, I want my order to show as paid and confirmed right after paying, so that I trust the result.
12. As a customer, I want a "Request refund" action on a paid order instead of "Pay", so that I only see actions that make sense.
13. As a customer, I want a clear message when I try to pay after the payment window closed, telling me to place a new order, so that I know what to do.
14. As a customer, I want a clear message when I try to pay an order that is already paid, so that I know I was not charged twice.
15. As a customer, I want a double click on "Pay" to charge me only once, so that I never pay twice.
16. As a customer, I want an email with my order summary after a successful payment, so that I have a record of my purchase.
17. As a customer, I don't want an email for a failed payment, so that my inbox only contains meaningful messages.
18. As a customer, I don't want to be able to pay someone else's order, so that orders stay private.

**Expiry**

19. As a customer who didn't pay in time, I want my order to be cancelled automatically, so that it doesn't stay open forever.
20. As a customer, I want my order to expire even if I closed the browser, so that expiry doesn't depend on my activity.
21. As a customer whose order expired, I want my coupon to be usable again, so that I can use it in a new order.
22. As a customer, I want an expired order to show as expired / cancelled in "My orders", so that I know it was not completed.
23. As another customer, I want stock held by an unpaid, expired order to become available again, so that I can buy the last Monitor.
24. As a customer paying in the last second, I want my payment to either succeed fully or be rejected without a charge, so that I'm never charged for a cancelled order.

**Shop and operations**

25. As the shop, I want the coupon of a paid order to be used up, so that a single-use coupon cannot be used again.
26. As the shop, I want the coupon to stay used up after a refund, so that refunds don't hand out new discounts.
27. As the shop, I want completed and abandoned order counters updated exactly once per order, so that customer statistics are correct.
28. As the shop, I want the confirmation email to be recorded in the same step as the payment, so that no confirmation is ever lost, even if the queue is down.
29. As the shop, I want at most one confirmation email per order, so that retries never spam the customer.
30. As the shop, I want expiry to be safe when several workers run it at the same time, so that we can scale workers without double-processing.
31. As the shop, I want expiry processed in small batches with one short transaction per order, so that customers placing orders are not blocked.
32. As the shop, I want payment attempts recorded only when the provider was actually called, so that the history shows real attempts, not rejected clicks.
33. As a reviewer, I want to shorten the payment window by configuration, so that I can see expiry without waiting 10 minutes.
34. As a reviewer, I want the order details to show the confirmation email status, so that I can see that email delivery is independent of payment.
35. As a developer, I want the payment provider behind an interface, so that the fake can be replaced by a real provider and swapped in tests.
36. As a developer, I want the expiry routine to be a plain service function, so that the worker only schedules it and tests can call it directly.
37. As a developer, I want the payment-versus-expiry race proven by a deterministic test, so that correctness does not depend on luck with timing.

## Implementation Decisions

**Modules**

- **Payment provider (new).** An interface `PaymentProvider` with one operation, `charge`, and a `FakePaymentProvider` implementation. Input: order id, amount (minor units), currency, and the simulated outcome. Output: either succeeded with a provider reference (`fake_…`) or failed with a reason (`"Card declined (simulated)"`). Deterministic: the outcome chosen by the customer is the outcome returned. One provider instance is used by the service and can be replaced in tests.
- **Payment service (new).** `payOrder(customer, orderId, outcome)` – the whole payment in one transaction (below). Returns the order details.
- **Expiry service (new).** `expireOverdueOrders()` – expires overdue orders and returns how many were expired. No HTTP, no scheduling; the worker task will call it every ~15 s.
- **Order details (extended).** New `confirmationEmail` field; the details mapper reads the order's confirmation notification.
- **Order creation (changed).** The payment window comes from configuration instead of a constant.
- **Configuration (extended).** `PAYMENT_WINDOW_MINUTES`, positive integer, default 10, validated at startup; added to `.env.example`.
- **Domain errors (extended).** `ORDER_EXPIRED` (422), `ORDER_NOT_PAYABLE` (422).
- **Shared package (extended).** Payment request schema, `PaymentOutcome`, `ConfirmationEmailInfo`, extended `OrderDetails`.
- **No schema change.** `PaymentAttempt`, `OutboxEvent`, `Notification`, `paidAt` and `expiredAt` already exist.

**API contract**

`POST /api/orders/:id/payments` (header `X-Customer-Email`)

```ts
type PaymentRequest = { outcome: "SUCCESS" | "FAILURE" };   // strict object
```

| Situation | Response | Attempt recorded |
|---|---|---|
| Successful payment | `201` + `OrderDetails` (`PAID` / `CONFIRMED`, `actions: ["REQUEST_REFUND"]`, `confirmationEmail.status: "PENDING"`) | yes, `SUCCEEDED` |
| Failed payment | `201` + `OrderDetails` (still `PENDING` / `AWAITING_PAYMENT`, `actions: ["PAY"]`, last attempt `FAILED` with reason) | yes, `FAILED` |
| Deadline passed (whether or not the sweep has run) | `422 ORDER_EXPIRED` – "The payment window for order #12 has closed. Please place a new order." | no |
| Already paid / refund pending / refunded | `422 ORDER_NOT_PAYABLE` – "Order #12 has already been paid" | no |
| Another customer's or unknown order | `404 ORDER_NOT_FOUND` | no |
| Invalid body | `400 VALIDATION_ERROR` | no |

- A failed payment is not an HTTP error: the request was processed and an attempt was created (`201`); the outcome is data. The frontend renders the same order details either way.
- The amount is always the order's `totalMinor`; the client never sends an amount.

`OrderDetails` gains:

```ts
confirmationEmail: { status: "PENDING" | "SENT" | "FAILED"; sentAt: string | null } | null;  // null until paid
```

**Payment transaction (decision-rich part)** – agreed option B: the provider is called inside the transaction, after the order row is locked.

1. Lock the order row (`SELECT … FOR UPDATE`) for this customer, reading its status and whether `expiresAt > now()` **by the database clock**. Not found → `ORDER_NOT_FOUND`.
2. Not `PENDING` → `ORDER_EXPIRED` if it is `EXPIRED`, otherwise `ORDER_NOT_PAYABLE`. `PENDING` but past the deadline → `ORDER_EXPIRED`. Nothing is charged or recorded.
3. Call `provider.charge` with the order total and the requested outcome.
4. **Failed:** insert a `FAILED` attempt with the reason. Commit. The order is unchanged.
5. **Succeeded**, all in the same transaction:
   - conditional update `PENDING → PAID`, `AWAITING_PAYMENT → CONFIRMED`, `paidAt = now()` (the lock guarantees it matches; the condition stays as a safety net),
   - insert a `SUCCEEDED` attempt with the provider reference,
   - coupon used up: `expired = true`, still linked to the order (so it is clear which order used it),
   - `completedOrdersCount + 1`,
   - insert `OutboxEvent { type: ORDER_PAID }` and `Notification { type: ORDER_CONFIRMATION, status: PENDING }`.
6. Return the order details.

- Because the payment holds the order lock until commit, an expiry sweep that reaches the same order waits and then sees `PAID` – it skips it. A second "Pay" waits too and gets `ORDER_NOT_PAYABLE`. No compensation (automatic refund) is ever needed.
- Trade-off: a provider call inside a database transaction. Harmless with the instant fake; with a real provider the README describes the production approach (asynchronous payment confirmed by a provider webhook; the same conditional transition runs when the webhook arrives; a confirmation arriving after expiry triggers an automatic refund).

**Expiry routine**

1. Select up to **100** orders with `paymentStatus = PENDING` and `expiresAt <= now()` (uses the existing `(paymentStatus, expiresAt)` index). The rest are picked up by the next run.
2. For each order, one short transaction:
   1. claim the order with `SELECT … FOR UPDATE SKIP LOCKED` **where** still `PENDING` and `expiresAt <= now()` (code review: an order being paid is skipped instead of waited for), then `PENDING → EXPIRED`, `AWAITING_PAYMENT → CANCELLED`, `expiredAt = now()`. Nothing claimed → paid, expired by someone else, or being paid right now → skip;
   2. return stock for every line (`inStock + quantity`), in product-id order;
   3. release the coupon (`reservedByOrderId = null` where reserved by this order and not used up);
   4. `abandonedOrdersCount + 1`.
3. Return the number of orders expired.

- Many workers can run it simultaneously: the conditional update in step 2.1 lets exactly one of them expire a given order, so stock, coupon and counter change exactly once.
- **Global lock order**, kept by every operation to avoid deadlocks: order row → product rows (by product id) → coupon → customer. Order creation locks products then the coupon; payment locks the order, then coupon and customer; expiry locks the order, products, coupon, customer.

**Confirmation email (recorded here, implemented in the worker task)**

- Sent only after a successful payment. Content: HTML order summary (number, lines, quantities, discount, VAT, total, currency) and one PDF attachment, a **"DEMO INVOICE"** with demo seller details and a clear note that it is not a real VAT invoice. PDF generated with `pdfkit` (new library, introduced in the worker task).
- Failed payments produce no email; the message is on-site only.

**Frontend behaviour agreed for the frontend task**

- After a successful payment: a small screen "Payment confirmed – order #12. Your order details will be sent to your email." The email status itself is not shown in the UI.
- After a failed payment: "Payment failed: Card declined (simulated)" with the pay buttons still available until the deadline.
- `ORDER_EXPIRED` → the "payment time expired" message and "Order again" agreed in the order-creation spec.

## Testing Decisions

A good test checks behaviour visible from outside the seam (HTTP response and database state, or the return value and database state of a service call), not internal steps. Tests are named after the business scenario.

**Seam 1 – HTTP API** (Supertest + `fena_test`). Prior art: `place-order`, `order-details` and `concurrent-orders` tests.

- Successful payment: `201`, `PAID` / `CONFIRMED`, `paidAt`, `actions: ["REQUEST_REFUND"]`, one `SUCCEEDED` attempt with provider reference and the order total; coupon `expired = true` and still linked; `completedOrdersCount + 1`; one `ORDER_PAID` outbox event and one `PENDING` confirmation notification; `confirmationEmail.status = "PENDING"`.
- Failed payment, then retry: first `201` with a `FAILED` attempt ("Card declined (simulated)"), order still `PENDING`, no outbox event, no notification, counters unchanged; the retry succeeds and the history shows two attempts in order.
- Deadline passed while the order is still `PENDING`: `422 ORDER_EXPIRED`, no attempt recorded, nothing charged.
- Order already expired by the sweep: `422 ORDER_EXPIRED`.
- Already paid: `422 ORDER_NOT_PAYABLE`, still one attempt.
- Double click: two concurrent successful payments → exactly one `201` and one `422 ORDER_NOT_PAYABLE`; one attempt; counter +1 once; one outbox event.
- Another customer's order → `404`; unknown order → `404`; invalid or missing `outcome` → `400`.
- Order details of an unpaid order have `confirmationEmail: null`.

**Seam 2 – Expiry service, called directly** (real `fena_test`). New seam, at the highest point the worker will use.

- An overdue order becomes `EXPIRED` / `CANCELLED` with `expiredAt`; stock is returned (Monitor back to 1, Sofa from −1 back to 0); the coupon is released and appears in `/me` again; `abandonedOrdersCount + 1`; the function returns 1.
- Orders still inside the window and paid orders are untouched.
- Running it twice expires nothing the second time; counters are not incremented again.
- Two concurrent runs expire each order exactly once.

**Payment versus expiry (deterministic).** The test replaces the provider's `charge` with a slow version. The order's deadline is a few hundred milliseconds away; the payment starts inside the window and takes the lock; while the provider "works" the deadline passes and the test starts the expiry routine, waits until it is blocked on the order lock, then lets the provider succeed. Result: `PAID`, the expiry routine expired 0 orders, stock not returned, `abandonedOrdersCount` unchanged, `completedOrdersCount + 1`.

**Configuration.** Order creation uses `PAYMENT_WINDOW_MINUTES` (existing creation test keeps asserting 10 minutes with the default).

## Out of Scope

- Worker process, BullMQ, the repeatable 15 s schedule, the outbox relay, sending emails and the PDF (worker task).
- Refunds (`REQUEST_REFUND` action is only displayed).
- Frontend screens.
- Real payment provider, webhooks, card data, 3-D Secure.
- Idempotency keys (double click is handled by the order lock + status check).
- A dev endpoint to force expiry (the configurable window covers the demo).

## Further Notes

- **README updates:** Business assumptions (failed payment keeps the order open, attempts recorded only when the provider was called, coupon used up on payment, email only on success, configurable window); Technical decisions (provider called inside the transaction after locking the order, global lock order, expiry as a service with per-order transactions and batch of 100, outbox + notification written with the payment); Production readiness (async provider + webhook + automatic refund for late confirmations); demo instructions for `PAYMENT_WINDOW_MINUTES=1`.
- The expiry routine closes the review finding from order creation ("reservations are never released"); once the worker schedules it, the remaining gap is at most one sweep cycle.
- Glossary terms introduced here: Payment provider, Provider reference, Expiry routine, Confirmation email, Demo invoice.
