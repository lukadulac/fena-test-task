# Business assumptions

Rules that were unclear in the brief and how they were decided. The most important ones are summarised in the [README](../README.md#business-assumptions).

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
