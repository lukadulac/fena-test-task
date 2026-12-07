# Glossary

Terms used the same way in code, API, UI, emails and docs.

| Term | Meaning |
|---|---|
| **Customer** | An existing shop customer (seed data). Has a delivery country (GB / IE), an order currency (GBP / EUR) and their own coupons. |
| **Customer email** | How a customer identifies themselves ("Shop as"). Sent in the `X-Customer-Email` header on every customer endpoint. A stand-in for authentication, not a login. |
| **Catalog** | All products with their price in the customer's currency **including VAT** and their availability. |
| **Availability** | Whether a product can be added to the cart: `IN_STOCK`, `BACKORDER`, `OUT_OF_STOCK` or `NOT_AVAILABLE_IN_REGION`. |
| **Backorder** | Ordering a product that has no stock but is sellable when out of stock (`allowSellingWhenOutOfStock`). Stock goes below zero; `-2` = 2 units owed. |
| **Cart** | The products and quantities the customer is collecting. Lives only in the browser; creates nothing on the server. |
| **Quote** (order review) | The server's price calculation for a cart: lines, discount, VAT, totals. Read-only – reserves nothing. |
| **Order** | Created by "Place order". Holds a snapshot, reserved stock and coupon, and a payment deadline. |
| **Order number** | Human-readable number shown in the UI and emails (`#12`). The `id` (UUID) is used in URLs and the API. |
| **Line** (order item) | One product in an order with its quantity and amounts (net, discount, VAT, total). Each product appears at most once. |
| **Snapshot** | Values copied onto the order at creation: unit prices, product names, VAT rate, coupon code and percentage. Later catalog changes don't affect the order. |
| **Reservation** | Stock and coupon taken by an order when it is placed, so no one else can take them. Released when the order expires (stock also on refund). |
| **Usable coupon** | A customer's coupon that is not expired and not reserved by another order. |
| **Payment window** | The 10 minutes after order creation in which it can be paid. Ends at `expiresAt`; the server is the authority, the browser countdown is display only. |
| **Payment attempt** | One "Pay" click: `SUCCEEDED` or `FAILED` (with a reason). An order can have several; a failed attempt doesn't end the order. |
| **Payment status** | Money side of the order: `PENDING` → `PAID` / `EXPIRED`; `PAID` → `REFUND_PENDING` → `REFUNDED`. |
| **Order status** | Fulfilment side of the order: `AWAITING_PAYMENT` → `CONFIRMED` → `REFUNDED`, or `AWAITING_PAYMENT` → `CANCELLED`. |
| **Action** | Something the customer can do to an order right now, computed by the server: `PAY`, `REQUEST_REFUND`. The UI shows only the buttons the server returns. |
| **Order again** | Frontend-only: copies an order's lines back into the cart. Not a server action – a new quote checks everything again. |
| **Expiry sweep** | Background job (~every 15 s) that marks unpaid orders past `expiresAt` as `EXPIRED` and releases their reservations. |
| **Outbox event** | A row written in the same transaction as a status change ("order X was paid"); the worker turns it into a queue job, so side effects are never lost. |
| **Notification** | Delivery state of an email (e.g. the order confirmation), so retries never send it twice. |
| **Minor units** | Integer money in pence / cents. `103522` = €1,035.22. All amounts are stored and calculated this way. |
| **Basis points (bps)** | VAT rate as an integer: `2000` = 20%, `2300` = 23%. |
