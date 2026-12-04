# Spec: Pricing and order quote

Status: ready for implementation · Branch: `feature/pricing-and-quote`

## Problem Statement

A customer who has filled a cart cannot yet see what they would actually pay. Prices in the catalog data exclude VAT, are stored per currency, and the final amount depends on who the customer is: their order currency, their delivery country's VAT rate and which of their own coupons is valid for the items in the cart. Without a single, trusted calculation the customer could see one total in the review step and be charged a different one later, coupons could be applied to the wrong items, and rounding differences could creep in between screens.

## Solution

The customer sends their cart (products, quantities and an optional coupon code) and receives a full order review calculated by the server: each line with its net price, discount, VAT and total, plus order totals, all in the customer's currency. Nothing is reserved or saved; the review can be requested as often as the cart changes. If something prevents the order (unknown customer, a product not sold in the customer's currency, not enough stock, an invalid coupon), the customer gets a clear, specific message instead of a total.

The same pricing calculation will later be used when the order is actually created, so the reviewed total and the charged total can never differ.

## User Stories

1. As a customer, I want to see the price of every line in my cart in my own currency, so that I know what each item costs me.
2. As a customer, I want to see the net amount, discount, VAT and total for each line, so that I understand how the total is built.
3. As a customer, I want to see order totals (net, discount, VAT, total payable), so that I know exactly what I will be charged.
4. As a customer, I want quantities to be reflected in the line amounts, so that buying three chairs costs three times one chair.
5. As a customer delivering to the UK, I want UK VAT (20%) applied to all items, so that the price is legally correct for my country.
6. As a customer delivering to Ireland, I want Irish VAT (23%) applied to all items, so that the price is legally correct for my country.
7. As a UK customer who pays in EUR, I want EUR prices with UK VAT, so that both my currency and my delivery country are respected.
8. As an Irish customer who pays in GBP, I want GBP prices with Irish VAT, so that both my currency and my delivery country are respected.
9. As a customer, I want my discount to be applied before VAT, so that I pay VAT only on what I actually pay for the goods.
10. As a customer, I want to apply one of my own coupons by typing its code, so that I get the discount I was given.
11. As a customer, I want a coupon without a category to discount every line, so that a general coupon works on the whole order.
12. As a customer, I want a furniture coupon to discount only furniture lines, so that the discount matches what the coupon promises.
13. As a customer, I want an electronics coupon to discount only electronics lines, so that the discount matches what the coupon promises.
14. As a customer, I want products without a category to be discounted only by coupons without a category, so that category coupons behave predictably.
15. As a customer, I want a clear message when my category coupon matches nothing in my cart (e.g. "This coupon applies to furniture only"), so that I know why no discount was applied.
16. As a customer, I want a clear message when my coupon has expired, so that I don't expect a discount I won't get.
17. As a customer, I want a clear message when I type a code that is not one of my coupons, so that I can check for a typo.
18. As a customer, I want a clear message when my coupon is already held by another order that is awaiting payment, so that I understand it cannot be used twice.
19. As a customer, I want coupon codes to work regardless of upper/lower case and surrounding spaces, so that a small typing difference doesn't reject a valid coupon.
20. As a customer, I want to be told when a product is not sold in my currency, so that I can remove it instead of being surprised at checkout.
21. As a customer, I want to be told when there is not enough stock for the quantity I chose, so that I can lower the quantity before placing the order.
22. As a customer, I want made-to-order products (sellable when out of stock) to be quotable even with zero stock, so that I can still order them.
23. As a customer, I want the review to update every time I change my cart without anything being reserved, so that I can experiment freely.
24. As a customer, I want amounts rounded consistently to the nearest minor unit, so that the totals always add up exactly.
25. As a customer whose email is not registered, I want a clear "customer not found" response, so that I know I must use my registered email.
26. As a customer, I want invalid input (zero or huge quantities, an empty cart, unknown fields) to be rejected with a clear message, so that mistakes are caught early.
27. As the shop, I want all money calculations done on the server in integer minor units, so that no floating-point or client-side manipulation can change what is charged.
28. As the shop, I want coupons always looked up within the customer's own coupons, so that one customer cannot use another customer's coupon even if the code is the same.
29. As the shop, I want the quote to read data only and never change stock, coupons or orders, so that browsing and reviewing has no side effects.
30. As the shop, I want the same pricing calculation to be reused when orders are created, so that the reviewed and charged totals always match.
31. As a developer, I want the pricing rules in one pure module with no database or HTTP dependencies, so that money logic is easy to test and reason about.
32. As a developer, I want VAT rates kept in one configuration place, so that a rate change is a one-line change.
33. As a developer, I want the customer identified the same way on every customer endpoint, so that identity handling is consistent and easy to replace with real authentication later.
34. As a developer, I want error responses to have a stable code and a human-readable message, so that the frontend can show the message and react to the code.
35. As a developer, I want integration tests to run against a real, separate test database, so that database behaviour is tested without touching development data.

## Implementation Decisions

**Modules**

- **Pricing module (new, pure).** Contains all money rules and nothing else: no database, no HTTP, no clock. It receives everything it needs and returns a priced result or a domain error. It is the only place where discount, VAT and rounding are calculated, and it will be reused unchanged by order creation.
- **Quote service (new).** Loads the customer's coupon and the requested products from the database, checks business preconditions (product exists, has a price in the order currency, enough stock, coupon exists for this customer, not expired, not held by another active order), builds the pricing input and calls the pricing module. Read-only.
- **Customer identity (new, shared by all customer endpoints).** Reads the `X-Customer-Email` header, looks up the customer and makes them available to the controller. Missing/invalid header → validation error; unknown email → customer not found. This is the stand-in for authentication; in production it would be replaced by a token/session without changing the endpoints.
- **Orders controller + route (new).** Thin: validates the body with the shared schema, calls the quote service, returns the result.
- **Domain errors (extended).** New error classes for the codes below, mapped by the existing error handler.
- **Shared package (extended).** Request schema for the quote body and the response type, so frontend and backend use the same contract.
- **Configuration.** VAT rates per delivery country in basis points: GB 2000, IE 2300.

**Pricing module interface** (type shape, the decision-rich part):

```ts
type PricingInput = {
  vatRateBps: number;                       // 2000 = 20%
  lines: { productId: string; name: string; category: Category | null;
           unitPriceMinor: number; quantity: number }[];
  coupon: { code: string; percentage: number; category: Category | null } | null;
};

type PricedLine = PricingInput["lines"][number] &
  { netMinor: number; discountMinor: number; vatMinor: number; totalMinor: number };

type PricingResult = {
  lines: PricedLine[];
  totals: { netMinor: number; discountMinor: number; vatMinor: number; totalMinor: number };
};
// Throws CouponNotApplicableError when a category coupon matches no line.
```

**Calculation rules (agreed)**

- Per line: `net = unitPrice × quantity` → `discount = round(net × couponPct / 100)` only if the coupon applies to the line → `taxable = net − discount` → `vat = round(taxable × vatRateBps / 10000)` → `lineTotal = taxable + vat`.
- A coupon with category `null` applies to every line. A category coupon applies only to lines of the same category; lines with category `null` are not discounted by a category coupon.
- Rounding is **half-up, per line**, done with integer arithmetic only (no floating point). Order totals are sums of the rounded line values.
- At most one coupon per quote.

**API contract**

`POST /api/orders/quote`, header `X-Customer-Email: <email>`

Request body:

```json
{ "items": [{ "productId": "prd_001", "quantity": 2 }], "couponCode": "HOME15" }
```

- `items`: 1–50 entries, `quantity` integer 1–100, each `productId` at most once (duplicates → validation error).
- `couponCode`: optional; trimmed and matched case-insensitively; an empty string means no coupon.

Response `200`: `currency`, `deliveryCountry`, `vatRateBps`, `coupon` (`{ code, percentage, category }` or `null`), `lines` (product id, name, category, quantity, unit price, net, discount, VAT, total), `totals` (net, discount, VAT, total). All amounts are integer minor units.

Errors (`{ error: { code, message } }`), checked in this order, first failure is returned:

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Missing/invalid `X-Customer-Email` header |
| 404 | `CUSTOMER_NOT_FOUND` | No customer with that email |
| 400 | `VALIDATION_ERROR` | Invalid body |
| 404 | `PRODUCT_NOT_FOUND` | Unknown product id |
| 422 | `PRODUCT_NOT_AVAILABLE_IN_REGION` | Product has no price in the customer's currency |
| 422 | `INSUFFICIENT_STOCK` | `inStock < quantity` and the product is not sellable when out of stock |
| 422 | `COUPON_NOT_FOUND` | Code is not one of this customer's coupons |
| 422 | `COUPON_EXPIRED` | Coupon is expired (includes already used) |
| 422 | `COUPON_IN_USE` | Coupon is reserved by an order awaiting payment |
| 422 | `COUPON_NOT_APPLICABLE` | Category coupon matches no line ("This coupon applies to furniture only") |

**Other decisions**

- The quote is strictly read-only. Stock is checked, not reserved; the authoritative check happens again at order creation.
- Identity via header (not body or query) keeps emails out of URLs and logs and gives every customer endpoint one rule.
- The customer is identified before the body is validated, as authentication would be with a real token (implementation review: the error table was adjusted to match).

## Testing Decisions

A good test checks behaviour visible from outside the seam (inputs → outputs or HTTP request → HTTP response and database state), not internal function calls or how the code is structured. Tests are named after the business scenario they prove.

**Seam 1 – Pricing module (unit tests, no database).** Covers all money math, including synthetic inputs that seed data cannot produce:

- The agreed worked example: Aoife (IE, EUR, `HOME15` furniture) with Oak Dining Table + Headphones → table net 64900, discount 9735, VAT 12688, total 67853; headphones net 28999, discount 0, VAT 6670, total 35669; order total **103522**.
- GB 20% and IE 23% on the same cart give different VAT.
- Quantity multiplies before discount and VAT.
- Coupon with `null` category discounts all lines, including category-less products.
- Category coupon discounts only matching lines and never category-less lines.
- Category coupon with no matching line → `CouponNotApplicableError`.
- No coupon → all discounts 0.
- Half-up rounding at exactly .5 for both discount and VAT (e.g. 15% of 1110 = 166.5 → 167; 23% of 50 = 11.5 → 12) and odd prices (333 / 417).
- Totals equal the sums of the rounded line values.

**Seam 2 – HTTP API (integration tests, Supertest + real Postgres test database).** Covers lookups, business preconditions and the contract:

- Worked example through the endpoint returns exactly the same amounts.
- Harry (GB, EUR) gets EUR prices with 20% VAT; Siobhan (IE, GBP) gets GBP prices with 23% VAT.
- Missing header → 400; unknown email → 404 `CUSTOMER_NOT_FOUND`.
- Quantity 0, empty items, duplicate product → 400.
- Unknown product → 404.
- Walnut Bookshelf for a EUR customer → 422 `PRODUCT_NOT_AVAILABLE_IN_REGION`.
- Mechanical Keyboard (0 stock, not sellable) → 422 `INSUFFICIENT_STOCK`; Monitor quantity 2 (stock 1) → 422; Modular Sofa (0 stock, sellable) → 200.
- Oliver with `SUMMER25` → 422 `COUPON_EXPIRED`.
- `TECH20` is expired for Aoife but valid for Harry → per-customer lookup.
- Oliver with `HOME15` (not his coupon) → 422 `COUPON_NOT_FOUND`.
- Coupon held by an order awaiting payment (set up directly in the test database) → 422 `COUPON_IN_USE`.
- Aoife with `HOME15` and only Headphones → 422 `COUPON_NOT_APPLICABLE` with the furniture message.
- `home15 ` (lower case, trailing space) is accepted.
- After a quote, stock, coupons and orders in the database are unchanged.

**Test database.** Integration tests use the separate `fena_test` database (created by the Postgres init script). Migrations are applied once before the test run; data is reset and re-seeded before each test file so tests are independent.

**Prior art.** The existing API skeleton test (`createApp()` + Supertest, asserting status and the `{ error: { code } }` shape) is the pattern for Seam 2. There is no prior art for Seam 1; it is plain Vitest against pure functions.

## Out of Scope

- Creating orders, reserving stock and coupons, the 10-minute deadline.
- Payments, expiry, emails, refunds, the worker.
- `GET /api/me` and `GET /api/products` (catalog with VAT-inclusive prices).
- Frontend screens.
- Backorder limits (agreed: unlimited, documented as a limitation).
- Idempotency keys (agreed: not needed, documented for production).
- Authentication (the header is a stand-in).

## Further Notes

- Three small rules in this spec were not discussed explicitly and are proposed defaults; confirm or change before implementation: coupon codes are matched case-insensitively after trimming; duplicate product ids in one request are rejected rather than merged; errors are checked in the order of the table above.
- New business assumptions from this task (quantity 1–100, max 50 lines, case-insensitive coupon codes) go to the README "Business assumptions" section as part of the implementation.
- Order creation (next task) must call the same pricing module so quote and order totals are identical by construction.
