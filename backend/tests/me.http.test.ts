import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CUSTOMER_EMAIL_HEADER } from "@fena/shared";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { reserveCouponWithPendingOrder, resetDatabase } from "./helpers/database";

const OLIVER = "oliver.bennett@example.com";
const CONOR = "conor.byrne@example.com";

const app = createApp();

function me(email: string | null) {
  const req = request(app).get("/api/me");
  if (email !== null) req.set(CUSTOMER_EMAIL_HEADER, email);
  return req;
}

beforeAll(resetDatabase);
afterAll(() => prisma.$disconnect());

describe("GET /api/me", () => {
  it("returns the customer's profile and the VAT rate used for their prices", async () => {
    const res = await me(OLIVER);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      name: "Oliver Bennett",
      email: OLIVER,
      deliveryCountry: "GB",
      orderCurrency: "GBP",
      vatRateBps: 2000,
    });
  });

  it("lists only usable coupons – an expired coupon is not offered", async () => {
    const res = await me(OLIVER);

    expect(res.body.coupons).toEqual([{ code: "WELCOME10", percentage: 10, category: null }]);
  });

  it("does not list a coupon held by an order awaiting payment", async () => {
    await reserveCouponWithPendingOrder("cus_006", "HOME15");

    const res = await me(CONOR);

    expect(res.body.coupons.map((coupon: { code: string }) => coupon.code)).toEqual(["TECH20", "WELCOME10"]);
  });

  it("does not expose the shop's internal order counters", async () => {
    const res = await me(OLIVER);

    expect(res.body).not.toHaveProperty("completedOrdersCount");
    expect(res.body).not.toHaveProperty("abandonedOrdersCount");
    expect(res.body).not.toHaveProperty("id");
  });

  it("identifies the customer by email case-insensitively", async () => {
    const res = await me("  Oliver.Bennett@EXAMPLE.com ");

    expect(res.status).toBe(200);
    expect(res.body.name).toBe("Oliver Bennett");
  });

  it("rejects a missing header (400) and an unknown email (404)", async () => {
    const missing = await me(null);
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe("VALIDATION_ERROR");

    const unknown = await me("nobody@example.com");
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe("CUSTOMER_NOT_FOUND");
  });
});
