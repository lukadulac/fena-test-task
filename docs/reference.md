# Reference

Project structure, commands, demo data, the worked example and the API. Back to the [README](../README.md).

**Project structure**

```
backend/    REST API (src/server.ts) and background worker (src/worker.ts)
frontend/   React app (pages, components, api hooks, pure lib modules)
database/   Prisma schema, migrations, client and seed (@fena/database)
shared/     API contract: types and Zod schemas shared by backend and frontend
e2e/        Playwright end-to-end test (own workspace)
docs/       Architecture, decisions, assumptions, testing, specs, glossary
```

Stack: pnpm monorepo · Node 22 · TypeScript · Express 5 · Zod · Prisma · PostgreSQL · Redis + BullMQ · nodemailer + pdfkit · React 19 + Vite + TanStack Query + React Router + Tailwind v4 · Vitest + Supertest · Playwright.

**More commands**

```bash
pnpm redrive:emails               # re-queue failed or stuck emails after fixing the cause
pnpm redrive:refunds              # re-queue refunds stuck in REFUND_PENDING for more than 15 minutes
pnpm db:migrate --name <change>   # new SQL migration after editing database/prisma/schema.prisma
pnpm db:deploy                    # apply pending migrations (what the migrate container and CI/CD run)
pnpm db:seed | db:reset | db:studio
```

Settings for demos (in `.env`, then restart the API and the worker): `PAYMENT_WINDOW_MINUTES` (default 10), `EMAIL_FAILURE_RATE` and `REFUND_FAILURE_RATE` (0–1, inject failures to see retries with backoff 5, 10, 20, 40 s).

**Demo customers** (seed data created for this task, confirmed by Fena; no passwords)

| Email | Country / currency | Coupons | Use it to check |
|---|---|---|---|
| `oliver.bennett@example.com` | GB / GBP | `WELCOME10` · `SUMMER25` (expired) | Basic GB flow, expired coupon |
| `aoife.murphy@example.com` | IE / EUR | `HOME15` (furniture) · `TECH20` (expired) | Category coupon, IE VAT, worked example |
| `harry.clarke@example.com` | **GB / EUR** | `TECH20` (electronics) | GB VAT on EUR prices |
| `siobhan.walsh@example.com` | **IE / GBP** | none | IE VAT on GBP prices, no coupon |
| `emily.carter@example.com` | GB / GBP | `COMEBACK5` | 6 abandoned orders; ordering not blocked |
| `conor.byrne@example.com` | IE / EUR | `WELCOME10`, `HOME15`, `TECH20` | Several coupons, only one per order |

The same code (`TECH20`) is expired for Aoife but valid for Harry and Conor – coupons are looked up per customer.

**Demo products**

| Product | GBP / EUR (excl. VAT) | Stock | Use it to check |
|---|---|---|---|
| Oak Dining Table · Office Chair | 549.00 / 649.00 · 189.99 / 219.99 | 12 · 25 | Furniture coupon |
| Noise-Cancelling Headphones | 249.99 / 289.99 | 40 | Electronics coupon |
| 27" 4K Monitor | 329.99 / 379.99 | **1** | Last item, two customers |
| Walnut Bookshelf · Smart Desk Lamp | 239.50 / – · – / 59.95 | 8 · 30 | GBP only · EUR only |
| Mechanical Keyboard · Modular Sofa | 119.99 / 139.99 · 1,299.00 / 1,499.00 | **0** · **0** | Not sellable · backorder |
| Cotton Tote Bag · Gift Card Sleeve | 9.99 / 11.99 · 3.33 / 4.17 | 200 · 3 | No category · odd prices for rounding |

**Worked example** (also an automated test) – Aoife (IE, EUR, `HOME15`) buys Oak Dining Table + Headphones:

| Line | Net | Discount | VAT 23 % | Total |
|---|---:|---:|---:|---:|
| Oak Dining Table (furniture) | 649.00 | 97.35 | 126.88 | 678.53 |
| Headphones (coupon does not apply) | 289.99 | 0.00 | 66.70 | 356.69 |
| **Order** | **938.99** | **97.35** | **193.58** | **€1,035.22** |

**API** – the customer is identified by the `X-Customer-Email` header; errors are `{ "error": { "code", "message", "details"? } }`.

| Endpoint | What it does |
|---|---|
| `GET /api/me` | Profile: name, country, currency, VAT rate, usable coupons |
| `GET /api/products` | Catalog: VAT-inclusive price in the customer's currency, availability, `stockLeft` (1–5) |
| `POST /api/orders/quote` | Review of a cart: lines, discount, VAT, totals (read-only) |
| `POST /api/orders` | Place order: reserve stock and coupon, snapshot prices, start the payment window (`201`) |
| `GET /api/orders` | 50 most recent orders with actions and `serverTime` |
| `GET /api/orders/:id` | Details: lines, totals, statuses, deadline, attempts, email status, refund dates, `actions` |
| `POST /api/orders/:id/payments` | `{ "outcome": "SUCCESS" \| "FAILURE" }` → `201` with details; `422 ORDER_EXPIRED` / `ORDER_NOT_PAYABLE` |
| `POST /api/orders/:id/refund` | Full refund of a paid order → `202` (`REFUND_PENDING`); `422 ORDER_NOT_REFUNDABLE` |
