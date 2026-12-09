# Spec: Frontend (web app)

Status: ready for implementation · Branch: `feature/frontend` · Terms: see [`docs/glossary.md`](../glossary.md) · Design: Claude Design canvas "Fena Orders" (18 artboards: desktop, mobile and state sheets for every screen, plus a component sheet)

## Problem Statement

The whole Orders module works through the API: identification by email, catalog, quote, order creation, payments with a 10-minute window, background expiry, confirmation emails and asynchronous refunds. A customer, or a reviewer, still has no way to use it. The frontend is a placeholder page. The brief asks that customers can browse products, build an order, review products, quantities, discounts, taxes and the total, simulate successful and failed payments, request a refund, and see their orders with current statuses and available actions. It also asks for a consistent experience across devices and screen sizes.

## Solution

A React single-page app that follows the Claude Design canvas and agreed "Option A" flow:

1. **Who's shopping?** The customer enters their email. A "Demo customers" list fills it with one click. The app checks the email with `/me` and remembers it in the browser. "Not you? Change" is always in the header.
2. **Catalog.** Products with VAT-inclusive prices in the customer's currency, an availability badge, a quantity stepper and "Add to cart". The customer's usable coupons are shown as a hint.
3. **Cart & order review.** The browser keeps the cart, one per customer. Every change is priced by the server quote. Each line shows net, discount, VAT and line total, and the summary shows the order totals. The customer applies one coupon by typing it or picking a chip. "Place order" creates the order and goes straight to payment.
4. **Payment.** A countdown based on server time, two simulation buttons, the result of each attempt and the payment history. Success shows a confirmation panel. If the window closes, an "Order again" panel replaces the buttons.
5. **My orders.** The 50 newest orders with status badges. Orders awaiting payment show "Pay now · mm:ss".
6. **Order details.** Lines, coupon, totals, both statuses and a timeline. The actions are the ones the server allows ("Pay now", "Request refund" with confirmation) plus "Order again". The page follows a refund in progress until it is done.

The frontend holds no business rules: it never calculates money, and it shows only the actions the server returns. Two small backend additions support the design: `serverTime` on the orders list, and `productId` on line errors.

## User Stories

**Identification**

1. As a customer, I want to enter my email to start shopping, so that I see prices in my currency and my own orders.
2. As a customer, I want a clear message when my email is not a customer ("No customer found with this email address"), so that I know to check it.
3. As a customer, I want an invalid email to be caught before it is sent, so that I fix typos quickly.
4. As a customer, I want "Continue" disabled while the email is empty and to show "Checking…" while it is verified, so that I don't submit twice.
5. As a reviewer, I want a "Demo customers" list with all six seed customers and a short hint for each (country, currency, what it demonstrates), so that I can try every scenario without copying emails.
6. As a customer, I want the app to remember me on this browser, so that a reload doesn't send me back to the email screen.
7. As a customer, I want to see who I'm shopping as (name, country, currency) and a "Not you? Change" link, so that I can switch identity at any time.
8. As a customer, I want to be sent back to the email screen if my email no longer exists on the server, so that the app never shows another state.

**Catalog**

9. As a customer, I want to see all products with name, description, category and price including VAT in my currency, so that I know what I'd pay.
10. As a customer, I want to see the VAT rate the prices include ("Prices include VAT (20%)"), so that the price is clear.
11. As a customer, I want a badge for every product's availability (In stock / Only N left / Made to order – ships when back in stock / Out of stock / Not available in your region), so that I know what I can order.
12. As a customer, I want products I can't order to have "Add to cart" disabled, and no price shown for products unavailable in my region, so that I can't build an impossible cart.
13. As a customer, I want to choose a quantity before adding to the cart, limited to the stock left when only a few are left (otherwise 1–100), so that I don't hit an error I could have avoided.
14. As a customer, I want a short confirmation with a "View cart" link after adding a product, so that I know it worked.
15. As a customer, I want to see my usable coupons in the catalog ("Apply at checkout"), so that I know a discount is available.
16. As a customer, I want the cart button in the header to show how many products are in my cart, so that I always know.

**Cart and order review**

17. As a customer, I want each line to show the unit price excluding VAT, quantity, net, discount, VAT and line total, so that I understand how the total is built.
18. As a customer, I want an order summary with net, discount, VAT (with rate) and total, and the note "Discount is applied before VAT", so that I can review what I will pay.
19. As a customer, I want to change quantities and remove lines in the cart and see prices update ("Updating prices…"), so that the review is always correct.
20. As a customer, I want to apply a coupon by typing its code or clicking one of my coupon chips, so that applying a discount is easy.
21. As a customer, I want the server's message under the coupon field when a coupon can't be used (expired, not found, already in use, wrong category), so that I know why.
22. As a customer, I want to remove the applied coupon, and to know that applying another one replaces it, so that the one-coupon rule is clear.
23. As a customer, I want a stock or region problem shown under the line it concerns, with "Remove" next to it, so that I can fix the cart quickly.
24. As a customer, I want "Place order" disabled while prices update or a problem is shown, and "Placing order…" while it runs, so that I can't place a wrong or double order.
25. As a customer, I want to know before placing the order that I will have 10 minutes to pay and that items and coupon are held for me, so that the deadline isn't a surprise.
26. As a customer, I want an empty-cart state with "Browse products", so that I know what to do next.
27. As a customer, I want my cart kept per customer on this browser, so that switching customer never shows someone else's cart and my cart is still there when I come back.

**Payment**

28. As a customer, I want to land on the payment screen right after placing the order, with a toast "Order #12 placed", so that I can pay immediately.
29. As a customer, I want a countdown "Complete payment within 07:42", a progress bar and the clock time until which items are held, so that I know how long I have.
30. As a customer, I want the countdown to be correct even if my device clock is wrong, so that I don't try to pay after the server's deadline.
31. As a customer, I want the countdown to turn amber under 2:00 and red under 0:30, so that I notice time running out.
32. As a customer, I want to see the amount and the order summary next to the pay buttons, so that I always know what I am paying.
33. As a customer, I want to simulate a successful or a failed payment, with both buttons disabled while the request runs, so that I can try both outcomes and never pay twice.
34. As a customer, I want a failed payment to show "Payment failed: Card declined (simulated). You can try again until the timer runs out." and keep the buttons, so that I can retry.
35. As a customer, I want a payment history (each attempt with result, amount and time), so that I see what happened.
36. As a customer, I want a success panel "Payment confirmed – order #12. Your order details and invoice will be sent to your email." with "View order" and "Continue shopping", so that I know the purchase is done.
37. As a customer, I want the buttons replaced by "Payment window closed … Items and coupon will be released." with "Order again" and "Back to shop" when the timer reaches 0 or the server says the order expired, so that I know what to do.
38. As a customer, I want an "already paid" panel if I open the payment page of an order that was paid (for example in another tab), so that I don't worry about paying twice.

**My orders**

39. As a customer, I want my 50 newest orders with number, date, item count, total, status badge and action, so that I can find an order quickly.
40. As a customer, I want "Pay now · 07:15" on orders that are awaiting payment, counting down on server time, so that I can go back and pay.
41. As a customer, I want "View" on every other order, so that refunds and other details are handled on the details page.
42. As a customer, I want an empty state "No orders yet" with "Start shopping", so that I know what to do.
43. As a customer on a phone, I want the orders list as cards instead of a wide table, so that it is readable.

**Order details**

44. As a customer, I want to see the order number, a status badge, the date placed and both statuses ("Payment: Paid · Order: Confirmed"), so that I know exactly where the order is.
45. As a customer, I want the lines with quantity, unit price, discount, VAT and total, the coupon, currency, delivery country, VAT rate and totals, so that I can check the order.
46. As a customer, I want a timeline (placed, each payment attempt, paid, refund requested, refunded, or expired), so that I see the order's history.
47. As a customer, I want "Pay now" when the server allows payment, so that I can finish a pending order.
48. As a customer, I want "Request refund" when the server allows it, with a confirmation "Refund £205.19 for order #12? The full amount will be returned. Coupon WELCOME10 will not be returned.", so that I don't refund by mistake.
49. As a customer, I want "Refund in progress" straight after requesting, and the page to change to "Refunded" by itself, so that I don't need to reload.
50. As a customer, I want a calm message if a refund takes longer than a minute ("This is taking longer than usual. You can leave this page – we'll email you when it's done."), so that I'm not left waiting.
51. As a customer, I want a clear message if the refund is rejected ("Order #12 cannot be refunded. Nothing was changed."), so that I know nothing happened.
52. As a customer, I want "Order again" on every order that isn't awaiting payment, which replaces my cart with that order's products and opens the cart, so that I can buy the same thing again quickly.
53. As a customer, I want "Order not found" with "Back to my orders" for an order that isn't mine or doesn't exist, so that I'm not stuck.

**Every screen**

54. As a customer, I want every screen to work well on a phone and on a desktop, so that I can shop on any device.
55. As a customer on a phone, I want a menu with "My orders" and "Change customer", so that the header stays small.
56. As a customer, I want loading skeletons while data loads, so that the page doesn't jump.
57. As a customer, I want "Busy – please try again. Nothing was changed." when the server is temporarily busy, so that I know retrying is safe.
58. As a customer, I want "Something went wrong" with "Try again" if a page can't load, so that I can recover.
59. As a keyboard or screen-reader user, I want real buttons, links and labels, visible focus, 44 px touch targets and statuses as text plus colour, so that I can use the shop.
60. As a customer, I want money and dates in a familiar format (`€1,035.22`, `8 Dec 2026, 14:52`), so that amounts are easy to read.

**Developer and reviewer**

61. As a developer, I want the frontend to contain no money calculation and no status rules, only formatting and display, so that business rules live in one place.
62. As a developer, I want all API shapes from the shared package, so that frontend and backend cannot drift.
63. As a reviewer, I want one end-to-end browser test of the main flow, so that I can see the whole system working with one command.

## Implementation Decisions

**Rule: mobile-first, one breakpoint (agreed with Luka)**

- Every page and component is written for mobile first. Unprefixed Tailwind classes are the mobile layout. Desktop is added only with `lg:` (1024 px). No `sm:`/`md:` layout switches.
- This matches the design: mobile at 390 px, desktop at 1280 px with a content width of about 1100 px. At phone width, tables become cards, the cart summary moves under the lines, and the header actions move into a menu.

**Pages and routes (agreed)**

| Route | Screen |
|---|---|
| `/` | Who's shopping? (with a remembered email → `/products`) |
| `/products` | Catalog |
| `/cart` | Cart & order review |
| `/orders` | My orders |
| `/orders/:id` | Order details |
| `/orders/:id/pay` | Payment |

- Every route except `/` needs a remembered email; without one → `/`. Any `CUSTOMER_NOT_FOUND` response clears the email and goes to `/`.
- URLs use the order `id` (UUID); screens show the order number (`#12`).
- After "Place order" → `/orders/:id/pay`. A successful payment stays on that page and shows the success panel. Opening the payment page for an order that is no longer payable shows the matching panel ("already paid" or "payment window closed") instead of the buttons.

**Frontend modules**

- **Customer session.** Remembers the email in localStorage, loads `/me` (name, country, currency, VAT rate, usable coupons) and exposes "change customer". The API client adds the `X-Customer-Email` header to every request.
- **Cart store.** One cart per customer email in localStorage, holding product ids, quantities and the applied coupon code only. No prices. Operations: add (adds to the quantity of an existing line), set quantity (clamped to 1…limit), remove, apply/remove coupon, replace with an order's lines (Order again: no coupon), and clear (after a placed order). Written as pure functions over the cart value, plus a thin localStorage wrapper.
- **Quantity limit.** `stockLeft` when the catalog returns it (1–5), otherwise `MAX_QUANTITY_PER_LINE` (100). The server still validates.
- **Time left.** Pure function: from `expiresAt` and `serverTime` (taken when the response arrived) plus the time elapsed locally → seconds left, never below 0, and the urgency level (normal / under 2:00 / under 0:30). A hook ticks every second. Used on the payment screen, in the orders list and on the details page.
- **Status label.** Pure mapping from payment status to the badge text and colour: `PENDING` → Awaiting payment, `PAID` → Paid, `EXPIRED` → Expired – not paid, `REFUND_PENDING` → Refund in progress, `REFUNDED` → Refunded. The stored status is shown as is (agreed). An order past `expiresAt` that the sweep hasn't reached yet stays "Awaiting payment", but its "Pay now" disappears when the local countdown hits 0.
- **Formatting.** `Intl.NumberFormat("en-GB", { style: "currency" })` from minor units, and `Intl.DateTimeFormat("en-GB")` for dates and times. VAT from basis points (`2300` → `23%`). Formatting only, never arithmetic on amounts beyond minor → major for display.
- **Data fetching.** TanStack Query for `/me`, `/products`, quote, orders list and order details. Mutations for place order, pay, request refund. Lists refetch on window focus (the default). There is no constant polling except for refunds (below).
- **Quote in the cart.** The quote is requested whenever the cart (items or coupon) changes, with a short debounce. While it runs, the summary shows "Updating prices…" and "Place order" is disabled. Errors:
  - Coupon codes (`COUPON_NOT_FOUND`, `COUPON_EXPIRED`, `COUPON_IN_USE`, `COUPON_NOT_APPLICABLE`): the server message goes under the coupon field, the coupon is taken off the cart, and the quote runs again without it.
  - Line problems (`INSUFFICIENT_STOCK`, `PRODUCT_NOT_AVAILABLE_IN_REGION`): the message goes under the line with `details.productId`. "Place order" stays disabled until it is fixed. The server stops at the first problem, so one problem shows at a time.
  - `PRODUCT_NOT_FOUND` (stale cart): the line is dropped and a toast explains it.
- **Place order.** Same error handling as the quote (the order re-checks everything). On `201`: clear the cart, toast "Order #N placed", go to payment. `TRY_AGAIN` (503) → "Busy – please try again" toast.
- **Payment.** The response is always the order details, for both success and failure (`201`). The latest attempt decides the message: a failure reason shows as an alert, and success switches to the success panel. `ORDER_EXPIRED` → expired panel. `ORDER_NOT_PAYABLE` → already-paid panel. When the countdown reaches 0: the expired panel shows at once and the order is refetched once.
- **Refund.** Confirmation in a native `<dialog>`. The text includes the amount, the order number and, when the order has a coupon, "Coupon X will not be returned". On `202`: toast "Refund requested", badge "Refund in progress". `ORDER_NOT_REFUNDABLE` → inline alert "Order #N cannot be refunded. Nothing was changed."
- **Refund polling (agreed).** While the order is `REFUND_PENDING`, the details page refetches every 2 s. After 60 s it shows the "taking longer than usual" message and refetches every 10 s, without stopping. Polling stops as soon as the status changes.
- **Order again (agreed).** Offered on every order that is not `PENDING`. It replaces the cart with the order's lines, without a coupon, shows a toast "Cart replaced with items from order #N" and opens the cart, where a new quote checks everything.
- **Demo customers (agreed).** A constant list of the 6 seed customers with a short hint each (e.g. "GB · GBP · WELCOME10", "GB · EUR – currency differs from country", "6 abandoned orders"). One click fills the email and submits.
- **Shared components** (from the component sheet): header (desktop row; mobile icon cart + `<details>` menu), button variants (primary, secondary, danger, link, loading, disabled), status and availability badges, quantity stepper, coupon chip and applied coupon, price summary, countdown, toast (`react-toastify` behind our `useToast()`; `role="status"`, errors `role="alert"`; top-right under the header on desktop, bottom on mobile), confirmation dialog, skeletons, error / busy / empty states.
- **Look.** Inter, slate neutrals, one indigo accent `#4338CA`, danger `#B91C1C`, focus ring `#A5B4FC`, radius 10–16 px, 44 px touch targets, as Tailwind classes. Icons are inline SVG.
- **One new runtime library: `react-toastify`** (changed with Luka during ticket 03, replacing the hand-made toast). It is wrapped by our `useToast()`, so pages don't import it. Dialog (`<dialog>`), menu (`<details>`) and icons stay native or hand-made. The only new dev dependency is Playwright.
- **Frontend has no comments in code** (existing rule); the reasons live here and in the README.

**Backend changes (small, agreed)**

- `GET /api/orders` response gains `serverTime` (ISO string), like the order details, so the list countdown doesn't depend on the device clock.
- `INSUFFICIENT_STOCK` and `PRODUCT_NOT_AVAILABLE_IN_REGION` errors gain `details: { productId }`, both from the quote and from the conflict checks inside "Place order". The error shape stays `{ error: { code, message, details } }`.
- The shared contract is updated accordingly (`OrdersListResponse.serverTime`). No schema or migration changes.

**Dev and test setup**

- The Vite dev proxy target and port are read from environment variables, defaulting to `http://localhost:3000` and `5173`, so the e2e run can use other ports.
- The e2e test lives in its own workspace next to `backend/`, `frontend/`, `database/` and `shared/`, so the app packages stay unchanged.

## Testing Decisions

A good test checks behaviour from outside the seam: input → output of a pure function, HTTP request → response, or what a user sees in the browser. Tests are named after the scenario, not the function. The business rules are already covered by 187 backend tests, so frontend tests cover only frontend logic that could fail silently, plus one flow through the whole system.

**Seam 1: HTTP API (existing, Supertest + `fena_test`)**, for the two backend changes:

- The orders list includes `serverTime` close to the database time.
- The quote for a product with too little stock returns `details.productId` of that product. The same holds for a product without a price in the customer's currency.
- A "Place order" that loses the last item inside the transaction returns `INSUFFICIENT_STOCK` with `details.productId`. Prior art: the deterministic row-lock tests in the order-creation suite.

**Seam 2: frontend pure modules (new, Vitest in the frontend workspace, no DOM)**

- Cart: add merges quantities; quantity is clamped to 1…limit; remove; one cart per email (Oliver's cart is not Aoife's); Order again replaces the cart and drops the coupon; clear after placing an order.
- Time left: computed from `expiresAt − serverTime` regardless of the device clock; counts down with elapsed time; never negative; urgency changes at 2:00 and 0:30.
- Status label: every payment status maps to the agreed label.
- Formatting: `103522` EUR → `€1,035.22`; `20519` GBP → `£205.19`; `2300` bps → `23%`.
- `pnpm test` runs both backend and frontend tests.

**Seam 3: browser end-to-end (new, Playwright, `pnpm test:e2e`)**, one scenario (agreed):

- Aoife → "Demo customers" → add Oak Dining Table and Noise-Cancelling Headphones → apply `HOME15` → summary total **€1,035.22** (the worked example) → Place order → simulate failed payment (failure message visible, buttons still there) → simulate successful payment → "Payment confirmed" → My orders shows the order as Paid.
- Setup: `fena_test` is reset and re-seeded before the run with the existing reset helper. Playwright starts the API on port 3100 (against `fena_test`) and the frontend on 5174, so `pnpm dev` and the dev database are untouched. It needs `pnpm infra:up`. It must not run at the same time as `pnpm test`, because both use `fena_test` (README note). It does not need the worker.
- Not in e2e: refunds (they need the worker; covered by the backend e2e test) and expiry (covered by backend tests).

**Manual checks (README demo script):** responsive layouts at 390 px and 1280 px, last Monitor bought from two customers, expiry after 10 minutes, refund with the worker running, email in Mailpit.

## Out of Scope

- Authentication, registration, customer or product management (brief).
- Indicative prices for anonymous visitors (documented future improvement).
- Product images (monogram tiles as in the design).
- Refund from the orders list (agreed: details page only).
- Search, filters, sorting and pagination of the catalog and the orders list (50 newest, agreed earlier).
- Component tests (React Testing Library) and visual regression tests.
- Showing the email delivery status in the UI (agreed in the payments spec; it stays in the API).
- Internationalisation; the UI is English with `en-GB` formats.
- Showing paid orders' coupon reuse, partial refunds, multiple coupons.

## Further Notes

- **README "Business assumptions" additions:**
  - Demo customers list is a reviewer convenience.
  - The cart is kept per customer in the browser.
  - The catalog shows prices including VAT, while the cart shows the unit price excluding VAT plus the breakdown.
  - VAT is rounded per line, so a line total can differ by 1p/1c from "catalog price × quantity". Example: Gift Card Sleeve £3.33 × 3 → catalog £4.00 each (£12.00), order £11.99. The server amount is what is charged.
  - Order again replaces the cart and doesn't copy the coupon.
  - Refund is requested from the order details only.
- **README "Technical decisions" additions:**
  - Mobile-first with a single 1024 px breakpoint.
  - No UI kit: `<dialog>` and `<details>` are native; toasts use `react-toastify` behind `useToast()`.
  - Countdown on server time.
  - Refund polling at 2 s, then 10 s.
  - Playwright for one end-to-end flow.
- The design's sample data differs from the seed in places (e.g. Oliver shows `HOME15`); the implementation shows real API data.
- "N items" in the orders list is the number of distinct products (`itemCount`), as in the API.
- The design text "Items and coupon WELCOME10 were released" becomes future tense ("will be released"), because the sweep may not have run yet when the timer hits 0.
