import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { CUSTOMER_EMAIL_HEADER, type QuoteRequest } from "@fena/shared";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { resetDatabase } from "./helpers/database";

const OLIVER = "oliver.bennett@example.com";
const HARRY = "harry.clarke@example.com";
const EMILY = "emily.carter@example.com";
const CONOR = "conor.byrne@example.com";

const app = createApp();

function placeOrder(email: string, body: { items: QuoteRequest["items"]; couponCode?: string }) {
  return request(app).post("/api/orders").set(CUSTOMER_EMAIL_HEADER, email).send(body);
}

const items = (...lines: [string, number][]): QuoteRequest["items"] =>
  lines.map(([productId, quantity]) => ({ productId, quantity }));

async function stockOf(productId: string) {
  return (await prisma.product.findUniqueOrThrow({ where: { id: productId } })).inStock;
}

async function waitUntilARequestWaitsForALock() {
  for (let attempt = 0; attempt < 250; attempt++) {
    const [row] = await prisma.$queryRaw<{ waiting: bigint }[]>`
      SELECT count(*) AS waiting FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    if (row && row.waiting > 0n) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error("The request never waited for the locked row");
}

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

describe("concurrent orders – racing requests", () => {
  it("sells the last Monitor exactly once", async () => {
    const responses = await Promise.all([
      placeOrder(OLIVER, { items: items(["prd_004", 1]) }),
      placeOrder(HARRY, { items: items(["prd_004", 1]) }),
    ]);

    expect(responses.map((res) => res.status).sort()).toEqual([201, 422]);
    expect(responses.find((res) => res.status === 422)?.body.error.code).toBe("INSUFFICIENT_STOCK");
    expect(await stockOf("prd_004")).toBe(0);
    expect(await prisma.order.count()).toBe(1);
  });

  it("returns the loser's other reserved items when it loses the Monitor", async () => {
    const responses = await Promise.all([
      placeOrder(OLIVER, { items: items(["prd_002", 1], ["prd_004", 1]) }),
      placeOrder(EMILY, { items: items(["prd_002", 1], ["prd_004", 1]) }),
    ]);

    expect(responses.map((res) => res.status).sort()).toEqual([201, 422]);
    expect(await stockOf("prd_004")).toBe(0);
    expect(await stockOf("prd_002")).toBe(24);
    expect(await prisma.order.count()).toBe(1);
    expect(await prisma.orderItem.count()).toBe(2);
  });

  it("gives one coupon to only one of two simultaneous orders", async () => {
    const responses = await Promise.all([
      placeOrder(CONOR, { items: items(["prd_002", 1]), couponCode: "WELCOME10" }),
      placeOrder(CONOR, { items: items(["prd_002", 1]), couponCode: "WELCOME10" }),
    ]);

    expect(responses.map((res) => res.status).sort()).toEqual([201, 422]);
    expect(responses.find((res) => res.status === 422)?.body.error.code).toBe("COUPON_IN_USE");

    const winner = responses.find((res) => res.status === 201)!;
    const coupon = await prisma.coupon.findUniqueOrThrow({ where: { customerId_code: { customerId: "cus_006", code: "WELCOME10" } } });
    expect(coupon.reservedByOrderId).toBe(winner.body.id);
    expect(await stockOf("prd_002")).toBe(24);
    expect(await prisma.order.count()).toBe(1);
  });
});

describe("concurrent orders – conflict detected inside the transaction", () => {
  it("rolls back every reservation when the last Monitor is sold after the quote passed", async () => {
    const { response } = await prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Product" WHERE id = 'prd_004' FOR UPDATE`;
        const response = placeOrder(OLIVER, { items: items(["prd_002", 1], ["prd_004", 1]) }).then((res) => res);
        await waitUntilARequestWaitsForALock();
        await tx.product.update({ where: { id: "prd_004" }, data: { inStock: 0 } });
        return { response };
      },
      { timeout: 10_000 },
    );

    const res = await response;

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("INSUFFICIENT_STOCK");
    expect(await stockOf("prd_002")).toBe(25);
    expect(await prisma.order.count()).toBe(0);
  });

  it("rolls back the order and its stock when the coupon is taken after the quote passed", async () => {
    const { response } = await prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Coupon" WHERE "customerId" = 'cus_001' AND code = 'WELCOME10' FOR UPDATE`;
        const response = placeOrder(OLIVER, { items: items(["prd_002", 1]), couponCode: "WELCOME10" }).then((res) => res);
        await waitUntilARequestWaitsForALock();
        const otherOrder = await tx.order.create({
          data: {
            customerId: "cus_001",
            currency: "GBP",
            deliveryCountry: "GB",
            vatRateBps: 2000,
            netMinor: 0,
            discountMinor: 0,
            vatMinor: 0,
            totalMinor: 0,
            expiresAt: new Date(Date.now() + 10 * 60_000),
          },
        });
        await tx.coupon.update({
          where: { customerId_code: { customerId: "cus_001", code: "WELCOME10" } },
          data: { reservedByOrderId: otherOrder.id },
        });
        return { response };
      },
      { timeout: 10_000 },
    );

    const res = await response;

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("COUPON_IN_USE");
    expect(await stockOf("prd_002")).toBe(25);
    expect(await prisma.order.count()).toBe(1);
    expect(await prisma.orderItem.count()).toBe(0);
  });

  it("reports an expired coupon when it was used up by a paid order after the quote passed", async () => {
    const { response } = await prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Coupon" WHERE "customerId" = 'cus_001' AND code = 'WELCOME10' FOR UPDATE`;
        const response = placeOrder(OLIVER, { items: items(["prd_002", 1]), couponCode: "WELCOME10" }).then((res) => res);
        await waitUntilARequestWaitsForALock();
        await tx.coupon.update({
          where: { customerId_code: { customerId: "cus_001", code: "WELCOME10" } },
          data: { expired: true },
        });
        return { response };
      },
      { timeout: 10_000 },
    );

    const res = await response;

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("COUPON_EXPIRED");
    expect(await stockOf("prd_002")).toBe(25);
    expect(await prisma.order.count()).toBe(0);
  });
});
