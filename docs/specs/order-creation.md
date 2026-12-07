# Spec: Order creation, order list and details, customer profile and catalog

Status: ready for implementation · Branch: `feature/order-creation` · Terms: see [`docs/glossary.md`](../glossary.md)

## Problem Statement

A customer can already see what their cart would cost (the quote), but cannot actually buy anything. There is no order, nothing is reserved, and there is nowhere to see orders later. The frontend also has nothing to start from: it cannot confirm who the customer is after they enter their email, and it cannot show a catalog with the right prices and availability for that customer.

Without a reliable way to place an order, two customers could both "buy" the last Monitor, one coupon could be used in two orders at once, and the amount the customer is asked to pay could differ from the amount they reviewed. Without an order list and details, the customer cannot see what they ordered, what state it is in, or what they can do next.

## Solution

1. After entering their email, the customer is recognised: the app shows their name, delivery country, currency, the VAT rate used for prices, and the coupons they can still use.
2. The catalog shows every product with its price **including VAT** in the customer's currency and a clear availability: in stock (with "Only N left" when stock is low), available on backorder, out of stock, or not available in their region.
3. When the customer clicks **"Place order"**, the server prices the cart again with exactly the same calculation as the review, and in a single transaction reserves stock and the coupon, saves the order with a snapshot of all prices, and starts a 10-minute payment window. If another customer was faster (last item, same coupon), the customer gets the same clear message as in the review and nothing is reserved.
4. The customer sees a list of their orders (newest first) and the details of each order: lines, amounts, statuses, the payment deadline, payment attempts, and the actions they can take right now.

## User Stories

**Identification and profile**

1. As a customer, I want the shop to confirm my email belongs to a customer, so that I know I am shopping as the right person.
2. As a customer, I want to see my name after entering my email, so that I can spot a typo in my email immediately.
3. As a customer, I want to see my delivery country and currency, so that I understand which prices I am shown.
4. As a customer, I want to see which VAT rate is included in my prices, so that the prices are transparent.
5. As a customer, I want to see the coupons I can still use (code, percentage, category), so that I don't need to remember codes.
6. As a customer, I don't want to see expired or already-used coupons in that list, so that I am not offered discounts I cannot get.
7. As a customer, I don't want to see a coupon that is held by my other unpaid order, so that I only pick coupons that will work.
8. As a customer with an unknown email, I want a clear "customer not found" message, so that I know to use my registered email.

**Catalog**

9. As a customer, I want to see all products with prices in my currency, so that I can compare them.
10. As a customer, I want catalog prices to include VAT, so that what I see is what I pay per unit.
11. As a UK customer paying in EUR, I want EUR prices with UK VAT, so that both my currency and my country are respected.
12. As a customer, I want products not sold in my currency to be marked "Not available in your region" without a price, so that I don't try to buy them.
13. As a customer, I want sold-out products that cannot be backordered to be marked "Out of stock", so that I don't try to buy them.
14. As a customer, I want made-to-order products with no stock to be marked as available on backorder, so that I know they can be bought but will take longer.
15. As a customer, I want to see "Only N left" when a product has 5 or fewer units, so that I know to decide quickly.
16. As the shop, I don't want to reveal exact stock levels above 5, so that stock information stays internal.

**Placing an order**

17. As a customer, I want to place an order for the items in my cart with one click, so that I can proceed to payment.
18. As a customer, I want the order to have exactly the amounts I reviewed, so that I am never charged something different.
19. As a customer, I want the final amount shown on the payment screen before I pay, so that I always see what I am paying even if something changed since the review.
20. As a customer, I want my items reserved when I place the order, so that nobody can buy them from under me while I pay.
21. As a customer, I want my coupon reserved when I place the order, so that the discount is guaranteed while I pay.
22. As a customer, I want to know I have 10 minutes to pay, so that I understand the order is not final yet.
23. As a customer, I want a clear message when the last unit was bought by someone else while I was reviewing, so that I can change my cart.
24. As a customer, I want a clear message when my coupon was taken by another of my orders in the meantime, so that I understand why it was not applied.
25. As a customer, I want nothing to be reserved when my order is rejected, so that a failed attempt has no side effects.
26. As a customer, I want to order made-to-order products even when they have no stock, so that I can still buy them.
27. As a customer, I want to be able to place another order while an earlier one is still awaiting payment, so that I am not blocked by an order I abandoned.
28. As a customer, I want my cart emptied after the order is placed, so that I don't accidentally place the same order twice.
29. As a customer, I want the "Place order" button disabled while the request runs, so that a double click does not create two orders.
30. As a customer, I want a short order number (e.g. `#12`), so that I can refer to my order easily.

**My orders**

31. As a customer, I want to see a list of my orders, newest first, so that I can find a recent order quickly.
32. As a customer, I want each order in the list to show its number, date, statuses, total and number of items, so that I can recognise it without opening it.
33. As a customer, I want to see only my own orders, so that my orders stay private and I am not confused by others.
34. As a customer, I want to open an order and see its lines, quantities, discounts, VAT and total, so that I know exactly what I bought.
35. As a customer, I want the order to show the prices, VAT rate and coupon from the moment I ordered, so that later catalog changes don't change my order.
36. As a customer, I want to see the payment status and the order status, so that I know whether I paid and what happens next.
37. As a customer, I want to see how much time is left to pay, based on the server's clock, so that a wrong clock on my device doesn't mislead me.
38. As a customer, I want to see the history of my payment attempts, so that I understand why an order is still waiting for payment.
39. As a customer, I want a "Pay now" button only while the order can still be paid, so that I am never offered an action that will fail.
40. As a customer, I want a "Request refund" button only when the order is paid, so that I only see actions that make sense.
41. As a customer whose payment window has run out, I want a clear message that the order will be cancelled and the items released, so that I know I must order again.
42. As a customer whose order expired, I want an "Order again" button that puts the same items back into my cart, so that I can buy them again with one click.
43. As a customer, I want "Order again" to go through the review again, so that I see current prices, stock and coupon validity before placing a new order.
44. As a customer, I want a "not found" message when I open an order that is not mine, so that other customers' orders are never shown to me.

**Shop and developer**

45. As the shop, I want two customers buying the last unit at the same time to result in exactly one order, so that we never sell stock we don't have.
46. As the shop, I want one coupon to be held by at most one active order, so that a single-use coupon is never used twice.
47. As the shop, I want stock and coupon reservations and the order to be saved all together or not at all, so that a failure never leaves stock or coupons locked by an order that doesn't exist.
48. As the shop, I want the order to be priced by the same code as the review, so that there is one implementation of money rules.
49. As the shop, I want the order list limited to the 50 most recent orders, so that a response can never grow without bound.
50. As a developer, I want the server to compute the available actions, so that business rules live in one place and the UI just renders buttons.
51. As a developer, I want the order details response to already contain payment attempts, so that the contract does not change when payments are added.
52. As a developer, I want "Place order" to return the same shape as the order details, so that the frontend can go straight to the payment screen without another request.
53. As a developer, I want all new request and response shapes in the shared package, so that frontend and backend cannot drift.
54. As a developer, I want concurrency rules tested against a real database, so that the SQL conditions that protect stock and coupons are proven, not assumed.

## Implementation Decisions

**Modules**

- **Customer profile (new).** Returns the identified customer's public profile and usable coupons. Uses the existing customer identity middleware.
- **Catalog (new).** Returns all products priced for the identified customer, with availability. Read-only.
- **Pricing module (extended).** New pure helper: unit price including VAT for the catalog. Same half-up integer rounding as the rest of the module; no other changes.
- **Order service (new).** Creates orders, lists a customer's orders, and returns one order's details including the computed actions. Reuses the quote service for validation and pricing.
- **Orders controller and routes (extended).** Three new thin handlers next to the existing quote handler.
- **Domain errors (extended).** New `ORDER_NOT_FOUND` (404).
- **Shared package (extended).** Response types for profile, catalog, order summary, order details and actions; the create-order body reuses the quote request schema.
- **Configuration.** Payment window length (10 minutes) and the "low stock" threshold (5) defined once, not repeated in code.
- **No schema change.** The existing schema already has everything needed (reservation via `Coupon.reservedByOrderId`, snapshot columns on `Order` and `OrderItem`, `PaymentAttempt`, the `(customerId, createdAt)` index for the list).

**API contract** – all endpoints require the `X-Customer-Email` header (existing identity rule: missing/invalid → 400, unknown → 404 `CUSTOMER_NOT_FOUND`).

`GET /api/me` → `200`

```ts
type MeResponse = {
  name: string; email: string;
  deliveryCountry: "GB" | "IE"; orderCurrency: "GBP" | "EUR";
  vatRateBps: number;                       // 2000 = 20%
  coupons: { code: string; percentage: number; category: Category | null }[]; // usable only
};
```

- Usable coupon = not expired and not reserved by an order. Customer counters are **not** returned (internal shop data).

`GET /api/products` → `200`

```ts
type Availability = "IN_STOCK" | "BACKORDER" | "OUT_OF_STOCK" | "NOT_AVAILABLE_IN_REGION";
type CatalogProduct = {
  id: string; name: string; shortDescription: string; category: Category | null;
  availability: Availability;
  unitPriceInclVatMinor: number | null;     // null when NOT_AVAILABLE_IN_REGION
  stockLeft: number | null;                 // 1–5 when IN_STOCK and not backorderable, otherwise null
};
type ProductsResponse = { currency: Currency; vatRateBps: number; products: CatalogProduct[] };
```

- Availability, first match wins: no price in the customer's currency → `NOT_AVAILABLE_IN_REGION`; `inStock > 0` → `IN_STOCK`; sellable when out of stock → `BACKORDER`; otherwise `OUT_OF_STOCK`.
- Unit price incl. VAT = `unitPrice + roundHalfUp(unitPrice × vatRateBps / 10000)`, i.e. the same as a one-unit line without a coupon.
- Products ordered by id (stable).

`POST /api/orders` → `201` with `OrderDetails`

- Body: same schema as the quote (`items` 1–50, quantity 1–100, unique products, optional `couponCode`).
- Errors: exactly the quote's errors, with the same codes and status (422 for stock and coupon conflicts, also when the conflict is only detected during the transaction – agreed, not 409).

`GET /api/orders` → `200`

```ts
type OrderSummary = {
  id: string; number: number; createdAt: string;
  paymentStatus: PaymentStatus; orderStatus: OrderStatus;
  currency: Currency; totalMinor: number; itemCount: number;   // itemCount = number of lines
  expiresAt: string; actions: OrderAction[];
};
type OrdersListResponse = { orders: OrderSummary[] };          // 50 most recent, newest first
```

- No pagination (agreed). The response is an object (not a bare array) so a `nextCursor` can be added later without breaking the contract.

`GET /api/orders/:id` → `200` with `OrderDetails`; another customer's order or an unknown id → `404 ORDER_NOT_FOUND` (not 403, so existence is not revealed).

```ts
type OrderAction = "PAY" | "REQUEST_REFUND";
type OrderDetails = {
  id: string; number: number; createdAt: string;
  paymentStatus: PaymentStatus; orderStatus: OrderStatus;
  currency: Currency; deliveryCountry: Country; vatRateBps: number;
  coupon: { code: string; percentage: number; category: Category | null } | null;
  lines: QuoteLine[];                       // same shape as the quote → same UI component
  totals: MoneyAmounts;
  expiresAt: string;
  serverTime: string;                       // for the countdown: server clock, not the device's
  paymentAttempts: { id: string; status: "SUCCEEDED" | "FAILED";
                     amountMinor: number; failureReason: string | null; createdAt: string }[];
  actions: OrderAction[];
};
```

**Actions (computed by the server, at request time)**

| Action | When |
|---|---|
| `PAY` | `paymentStatus = PENDING` and `expiresAt > now` |
| `REQUEST_REFUND` | `paymentStatus = PAID` |

- The status shown is always the stored status. Between `expiresAt` and the next expiry sweep (up to ~15 s) an order is still `PENDING` but has no `PAY` action (agreed option A: one source of truth, no status computed on the fly).
- "Order again" is not a server action; the frontend offers it for `EXPIRED` orders.

**Placing an order (the decision-rich part)**

1. **Validate and price** with the existing quote service (no writes). Gives the same errors and the same amounts as the review. This is a pre-check, not the authority.
2. **One database transaction**, which is the authority:
   1. **Reserve stock** line by line, **sorted by product id**, each with one conditional update: decrement `inStock` by the quantity *where* the product id matches *and* (`inStock ≥ quantity` *or* sellable when out of stock). 0 rows updated → `INSUFFICIENT_STOCK`, whole transaction rolled back. Sorting gives every transaction the same lock order, so two concurrent orders for the same products cannot deadlock. Under Postgres' default isolation, a concurrent update waits for the row lock and then re-checks the condition against the committed value, which is what makes "last unit" safe.
   2. **Insert the order and its lines** with the snapshot from step 1: currency, delivery country, VAT rate, coupon code/percentage/category, per-line product name, category, unit price and amounts, totals. `paymentStatus = PENDING`, `orderStatus = AWAITING_PAYMENT`, `expiresAt = now + 10 minutes`.
   3. **Reserve the coupon** (if any) with one conditional update: set `reservedByOrderId` to the new order's id *where* it is this customer's coupon with this code, *and* not expired, *and* not reserved. 0 rows → `COUPON_IN_USE`, rolled back. This comes after the order insert because the reservation references the order.
3. **Respond** `201` with the order details (actions = `[PAY]`).

- Prices are taken from step 1. If a price changed in the milliseconds between step 1 and step 2, the order keeps the step-1 price; the payment screen always shows the order's final amount before paying (agreed option A). Product management is out of scope, so prices don't change in this system.
- Customer counters are not touched at creation (only on paid / expired / refunded).
- A customer may have several `PENDING` orders at once (agreed). Each reserves its own stock; a coupon can still be in only one.

**Frontend-facing behaviour agreed for later tasks** (recorded here so the API supports it):

- Cart is cleared after a successful "Place order"; "Order again" refills it from an order's lines and goes through the quote again.
- When the countdown reaches 0, the payment screen replaces the pay buttons with "Payment time expired. This order will be cancelled and the items released." plus "Order again", and refetches the order.
- The payments task adds `422 ORDER_EXPIRED` for a payment attempted after the deadline, with a message telling the customer to place a new order.

## Testing Decisions

A good test checks behaviour visible from outside the seam: HTTP request → HTTP response and database state, or input → output of a pure function. Tests are named after the business scenario they prove, not after internal functions. No new seams: the two existing ones are used.

**Seam 1 – Pricing module (unit, no database).** Prior art: the existing pricing tests.

- Unit price incl. VAT, half-up: Gift Card Sleeve GBP 333 at 20% → 400; EUR 417 at 23% → 513; GBP 333 at 23% → 410.

**Seam 2 – HTTP API (Supertest + real `fena_test` database).** Prior art: the existing quote HTTP tests (reset + re-seed per file, assert status, body and database state).

*Profile and catalog*
- `/me` for Oliver returns `WELCOME10` but not the expired `SUMMER25`; a coupon reserved by a pending order is not listed; counters are not in the response.
- `/products` for a GBP customer: Bookshelf `IN_STOCK`, Desk Lamp `NOT_AVAILABLE_IN_REGION` with `null` price; Keyboard `OUT_OF_STOCK`; Sofa `BACKORDER`; Monitor `IN_STOCK` with `stockLeft = 1`; Tote `stockLeft = null`; prices include VAT (Harry: EUR prices with 20% VAT).
- Unknown email → 404 on every new endpoint.

*Order creation*
- Worked example (Aoife, `HOME15`, Table + Headphones) → `201`, totals 103522, and **the order totals equal the quote totals** for the same body.
- After creation: stock decreased, coupon reserved by the new order, `expiresAt` ≈ now + 10 min, status `PENDING` / `AWAITING_PAYMENT`, actions `[PAY]`, customer counters unchanged.
- **Last Monitor:** two concurrent "Place order" requests (`Promise.all`) → exactly one `201`, one `422 INSUFFICIENT_STOCK`; Monitor stock is 0, never −1; exactly one order exists.
- **Rollback:** two concurrent orders each for Chair + Monitor → exactly one succeeds, and Chair stock decreased by exactly 1 (the loser's Chair reservation, if made, was rolled back); the loser left no order or lines behind.
- **Same coupon:** two concurrent orders by Conor with `WELCOME10` → exactly one `201`, one `422 COUPON_IN_USE`; the loser's stock reservation was rolled back.
- Sofa (0 stock, backorder) → `201`, stock −1.
- Validation and business errors are the same as the quote (spot checks: Keyboard → 422, unknown product → 404, expired coupon → 422, empty items → 400).
- **Snapshot:** after changing the product's price in the database, the order details still show the original prices and totals.
- A customer can create a second order while the first is still `PENDING`.

*List and details*
- List contains only the caller's orders, newest first, with `itemCount` and actions; returns at most 50.
- Details of another customer's order and of an unknown id → `404 ORDER_NOT_FOUND`.
- Actions: `PENDING` before the deadline → `[PAY]`; `PENDING` past the deadline (set `expiresAt` in the past directly in the test database) → `[]` and status still `PENDING`; `PAID` (set directly) → `[REQUEST_REFUND]`; `EXPIRED` → `[]`.
- `paymentAttempts` is an empty list for a new order; `serverTime` is present.

Note: in the concurrency tests the loser may be rejected either by the quote pre-check or inside the transaction, depending on timing. The tests assert the outcome (one winner, consistent stock and coupon), which must hold either way.

## Out of Scope

- Payments and payment attempts being written, `ORDER_EXPIRED`, the outbox (next task).
- Expiry sweep, worker, emails, refunds.
- Frontend screens (the agreed frontend behaviour above is implemented in the frontend task).
- Pagination of the order list (agreed: 50 most recent; cursor pagination documented for production).
- Rejecting an order when the price changed since the review (`expectedTotalMinor` → 409): documented as a production improvement.
- Limiting customers to one pending order.
- Order numbers starting at a higher value (`#1001`): orders start at `#1`.
- Idempotency keys, authentication, backorder limits (already agreed as not implemented).

## Further Notes

- **README updates as part of the implementation.** Business assumptions: several pending orders allowed; catalog prices include VAT per unit and checkout totals are authoritative (VAT is rounded per line, so 3 × Sleeve = £11.99 while 3 × the catalog price would be £12.00); `stockLeft` only shown for 1–5 units; usable coupons listed on the profile; another customer's order is reported as not found; cart cleared after placing an order. Technical decisions: lock order by product id; quote pre-check + transaction as authority; server-computed actions. Production readiness: cursor pagination, `expectedTotalMinor` price check.
- `expiresAt` is computed from the API server's clock while the payment check (next task) compares it with the database clock. Servers are NTP-synchronised in production, so the difference is negligible; noted in Limitations if it matters.
- Glossary terms introduced here: Availability, Backorder, Usable coupon, Action, Order again, Payment window – see `docs/glossary.md`.
