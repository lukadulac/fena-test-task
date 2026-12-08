# Glossary

Terms used the same way in code, API, UI, emails and docs.

| Term | Meaning |
|---|---|
| **Customer** | An existing shop customer (seed data). Has a delivery country (GB / IE), an order currency (GBP / EUR) and their own coupons. |
| **Customer email** | How a customer identifies themselves ("Shop as"). Sent in the `X-Customer-Email` header on every customer endpoint. A stand-in for authentication, not a login. |
| **Catalog** | All products with their price in the customer's currency **including VAT** and their availability. |
| **Availability** | Whether a product can be added to the cart: `IN_STOCK`, `BACKORDER`, `OUT_OF_STOCK` or `NOT_AVAILABLE_IN_REGION`. |
| **Backorder** | Ordering a product that has no stock but is sellable when out of stock (`allowSellingWhenOutOfStock`). Stock goes below zero; `-2` = 2 units owed. |
| **Cart** | The products and quantities the customer is collecting. Lives only in the browser; creates nothing on the server. Each customer email has its own cart in localStorage, so switching customer never mixes carts. Holds only product ids and quantities – never prices. |
| **Quote** (order review) | The server's price calculation for a cart: lines, discount, VAT, totals. Read-only – reserves nothing. |
| **Order** | Created by "Place order". Holds a snapshot, reserved stock and coupon, and a payment deadline. |
| **Order number** | Human-readable number shown in the UI and emails (`#12`). The `id` (UUID) is used in URLs and the API. |
| **Line** (order item) | One product in an order with its quantity and amounts (net, discount, VAT, total). Each product appears at most once. |
| **Snapshot** | Values copied onto the order at creation: unit prices, product names, VAT rate, coupon code and percentage. Later catalog changes don't affect the order. |
| **Reservation** | Stock and coupon taken by an order when it is placed, so no one else can take them. Released when the order expires (stock also on refund). |
| **Usable coupon** | A customer's coupon that is not expired and not reserved by another order. |
| **Payment window** | The 10 minutes after order creation in which it can be paid. Ends at `expiresAt`; the server is the authority, the browser countdown is display only. |
| **Payment attempt** | One charge sent to the payment provider: `SUCCEEDED` or `FAILED` (with a reason). An order can have several; a failed attempt doesn't end the order. A "Pay" rejected before reaching the provider (expired, already paid) is not an attempt. |
| **Payment provider** | The service that moves money. Here a `FakePaymentProvider` behind the `PaymentProvider` interface; it returns the outcome the customer chose. |
| **Payment outcome** | What the customer simulates on the payment screen: `SUCCESS` or `FAILURE`. |
| **Provider reference** | The provider's id for a successful charge (`fake_…`), stored on the attempt; a refund would use it. |
| **Payment status** | Money side of the order: `PENDING` → `PAID` / `EXPIRED`; `PAID` → `REFUND_PENDING` → `REFUNDED`. |
| **Order status** | Fulfilment side of the order: `AWAITING_PAYMENT` → `CONFIRMED` → `REFUNDED`, or `AWAITING_PAYMENT` → `CANCELLED`. |
| **Demo customers** | Reviewer convenience on the "Who's shopping?" screen: the 6 seed customers hard-coded in the frontend, one click fills the email. A real shop would never list customers; typing an email still works and an unknown one is still rejected. |
| **Time left** (countdown) | Display of the payment window: `expiresAt − serverTime` taken when a response arrives, then counted down locally. Independent of the device clock. Turns amber under 2:00 and red under 0:30. Display only. |
| **Status label** | The one badge the UI shows for an order, derived from the payment status: Awaiting payment, Paid, Expired – not paid, Refund in progress, Refunded. The details page also shows both raw statuses. |
| **Line problem** | A quote/place-order error tied to one cart line (`INSUFFICIENT_STOCK`, `PRODUCT_NOT_AVAILABLE_IN_REGION`); the API returns `details.productId` so the UI shows it under that line. |
| **Action** | Something the customer can do to an order right now, computed by the server: `PAY`, `REQUEST_REFUND`. The UI shows only the buttons the server returns. |
| **Order again** | Frontend-only: **replaces** the cart with an order's lines (no coupon) and opens the cart. Offered on every order that is not awaiting payment. Not a server action – a new quote checks everything again. |
| **Expiry routine / sweep** | `expireOverdueOrders()`: marks unpaid orders past `expiresAt` as `EXPIRED` / `CANCELLED`, returns their stock and coupon and counts them as abandoned – one short transaction per order. The worker runs it every ~15 s (the sweep). |
| **Outbox event** | A row written in the same transaction as a status change ("order X was paid"); the worker turns it into a queue job, so side effects are never lost. |
| **Notification** | Delivery state of an email (e.g. the order confirmation), so retries never send it twice. Created together with the payment. |
| **Confirmation email** | Sent after a successful payment only: HTML order summary plus a PDF demo invoice. Its status is shown in the order details (`confirmationEmail`). |
| **Demo invoice** | PDF attached to the confirmation email, clearly marked "DEMO INVOICE" with demo seller data – not a legal VAT invoice. |
| **Worker** | Separate process (same codebase as the API) that runs background jobs from Redis/BullMQ: expiry schedule, outbox relay, emails. Scales independently of the API. |
| **Job scheduler** | A BullMQ schedule stored in Redis (`expire-orders` every 15 s, `relay-outbox` every 2 s). Survives restarts; each tick runs on one worker. |
| **Outbox relay** | Job that moves unpublished outbox events into a queue (`jobId` = event id, so each event becomes one job) and marks them published. |
| **Temporary / permanent email failure** | Temporary (timeout, connection, SMTP `4xx`, simulated outage) is retried with backoff; permanent (SMTP `5xx`, e.g. mailbox does not exist) fails the notification at once. |
| **Re-drive** | Support command (`pnpm redrive:emails`) that queues `FAILED` confirmations, and `PENDING` ones stuck for over 15 minutes, again after the cause was fixed. |
| **At-least-once delivery** | An email is never lost, but a crash right after sending can cause one duplicate. Chosen over at-most-once, which could lose emails. |
| **Refund request** | "Request refund" on a paid order: `PAID → REFUND_PENDING` plus a `REFUND_REQUESTED` outbox event in one transaction. The API answers `202`; the money is returned later by the worker. Always the full amount. |
| **Refund job** | Worker job (`refunds` queue) that refunds the full amount through the payment provider and marks the order `REFUNDED`, returns stock and decrements `completedOrdersCount`. Idempotent: an order no longer `REFUND_PENDING` is skipped. |
| **Refund reference** | The provider's id for a refund (`fake_refund_…`), stored on the order. |
| **Refund confirmation email** | HTML email ("Refund for order #12") sent after the refund is done, through the same email pipeline as the confirmation. No PDF. Status shown as `refundEmail` in the order details. |
| **Bull Board** | Local dashboard of queues and jobs (`http://localhost:3001/queues`), served by the worker, not by the public API. |
| **Minor units** | Integer money in pence / cents. `103522` = €1,035.22. All amounts are stored and calculated this way. |
| **Basis points (bps)** | VAT rate as an integer: `2000` = 20%, `2300` = 23%. |
