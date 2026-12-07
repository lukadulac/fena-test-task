import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CUSTOMER_EMAIL_HEADER, type QuoteRequest } from "@fena/shared";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { reserveCouponWithPendingOrder, resetDatabase, snapshotMutableState } from "./helpers/database";

// Seam 2: POST /api/orders/quote through HTTP against the real test database.

const OLIVER = "oliver.bennett@example.com"; // GB / GBP – WELCOME10, SUMMER25 (expired)
const AOIFE = "aoife.murphy@example.com"; //   IE / EUR – HOME15 (furniture), TECH20 (expired)
const HARRY = "harry.clarke@example.com"; //   GB / EUR – TECH20 (electronics)
const SIOBHAN = "siobhan.walsh@example.com"; // IE / GBP – no coupons

const app = createApp();

function quote(email: string | null, body: unknown) {
  const req = request(app).post("/api/orders/quote");
  if (email !== null) req.set(CUSTOMER_EMAIL_HEADER, email);
  return req.send(body as object);
}

const items = (...lines: [string, number][]): QuoteRequest["items"] =>
  lines.map(([productId, quantity]) => ({ productId, quantity }));

beforeAll(resetDatabase);
afterAll(() => prisma.$disconnect());

describe("POST /api/orders/quote – pricing", () => {
  it("returns the agreed worked example for Aoife (IE, EUR, HOME15)", async () => {
    const res = await quote(AOIFE, { items: items(["prd_001", 1], ["prd_003", 1]), couponCode: "HOME15" });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      currency: "EUR",
      deliveryCountry: "IE",
      vatRateBps: 2300,
      coupon: { code: "HOME15", percentage: 15, category: "furniture" },
      lines: [
        { productId: "prd_001", name: "Oak Dining Table", unitPriceMinor: 64900, quantity: 1, netMinor: 64900, discountMinor: 9735, vatMinor: 12688, totalMinor: 67853 },
        { productId: "prd_003", unitPriceMinor: 28999, netMinor: 28999, discountMinor: 0, vatMinor: 6670, totalMinor: 35669 },
      ],
      totals: { netMinor: 93899, discountMinor: 9735, vatMinor: 19358, totalMinor: 103522 },
    });
  });

  it("uses the customer's currency and the delivery country's VAT independently (Harry GB/EUR, Siobhan IE/GBP)", async () => {
    const harry = await quote(HARRY, { items: items(["prd_003", 1]) });
    expect(harry.body).toMatchObject({ currency: "EUR", deliveryCountry: "GB", vatRateBps: 2000 });
    expect(harry.body.lines[0]).toMatchObject({ unitPriceMinor: 28999, vatMinor: 5800 });

    const siobhan = await quote(SIOBHAN, { items: items(["prd_003", 1]) });
    expect(siobhan.body).toMatchObject({ currency: "GBP", deliveryCountry: "IE", vatRateBps: 2300 });
    expect(siobhan.body.lines[0]).toMatchObject({ unitPriceMinor: 24999, vatMinor: 5750 }); // 5749.77 → 5750
  });

  it("treats an empty coupon code as no coupon (customer cleared the input)", async () => {
    const res = await quote(OLIVER, { items: items(["prd_002", 1]), couponCode: "  " });

    expect(res.status).toBe(200);
    expect(res.body.coupon).toBeNull();
  });

  it("returns coupon null and no discount when no coupon is given", async () => {
    const res = await quote(OLIVER, { items: items(["prd_002", 2]) });

    expect(res.status).toBe(200);
    expect(res.body.coupon).toBeNull();
    expect(res.body.totals).toMatchObject({ netMinor: 37998, discountMinor: 0 });
  });

  it("allows a made-to-order product with zero stock (Modular Sofa)", async () => {
    const res = await quote(OLIVER, { items: items(["prd_008", 3]) });

    expect(res.status).toBe(200);
    expect(res.body.lines[0]).toMatchObject({ productId: "prd_008", quantity: 3, netMinor: 389700 });
  });
});

describe("POST /api/orders/quote – customer identity", () => {
  it("rejects a request without the customer email header", async () => {
    const res = await quote(null, { items: items(["prd_001", 1]) });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("rejects an unknown email", async () => {
    const res = await quote("nobody@example.com", { items: items(["prd_001", 1]) });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("CUSTOMER_NOT_FOUND");
  });

  it("accepts the email regardless of case and surrounding spaces", async () => {
    const res = await quote("  Oliver.Bennett@Example.com ", { items: items(["prd_001", 1]) });

    expect(res.status).toBe(200);
  });

  it("unknown paths under /api/orders still return the normal route-not-found 404", async () => {
    const res = await request(app).get("/api/orders/typo");

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });
});

describe("POST /api/orders/quote – input validation", () => {
  it.each([
    ["empty items", { items: [] }],
    ["quantity 0", { items: items(["prd_001", 0]) }],
    ["quantity above 100", { items: items(["prd_001", 101]) }],
    ["fractional quantity", { items: items(["prd_001", 1.5]) }],
    ["the same product twice", { items: items(["prd_001", 1], ["prd_001", 2]) }],
    ["an unknown field", { items: items(["prd_001", 1]), discount: 50 }],
  ])("rejects %s with 400", async (_case, body) => {
    const res = await quote(OLIVER, body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("POST /api/orders/quote – products", () => {
  it("rejects an unknown product", async () => {
    const res = await quote(OLIVER, { items: items(["prd_999", 1]) });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("PRODUCT_NOT_FOUND");
  });

  it("rejects a product without a price in the customer's currency (Walnut Bookshelf for a EUR customer)", async () => {
    const res = await quote(AOIFE, { items: items(["prd_005", 1]) });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("PRODUCT_NOT_AVAILABLE_IN_REGION");
    expect(res.body.error.message).toContain("Walnut Bookshelf");
  });

  it("rejects an out-of-stock product that is not sellable (Mechanical Keyboard)", async () => {
    const res = await quote(OLIVER, { items: items(["prd_007", 1]) });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("INSUFFICIENT_STOCK");
  });

  it("rejects a quantity above stock (2 × Monitor with 1 in stock)", async () => {
    const res = await quote(OLIVER, { items: items(["prd_004", 2]) });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("INSUFFICIENT_STOCK");
  });
});

describe("POST /api/orders/quote – coupons", () => {
  it("rejects an expired coupon (Oliver SUMMER25)", async () => {
    const res = await quote(OLIVER, { items: items(["prd_001", 1]), couponCode: "SUMMER25" });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("COUPON_EXPIRED");
  });

  it("looks coupons up per customer: TECH20 is expired for Aoife but valid for Harry", async () => {
    const aoife = await quote(AOIFE, { items: items(["prd_003", 1]), couponCode: "TECH20" });
    expect(aoife.body.error.code).toBe("COUPON_EXPIRED");

    const harry = await quote(HARRY, { items: items(["prd_003", 1]), couponCode: "TECH20" });
    expect(harry.status).toBe(200);
    expect(harry.body.totals.discountMinor).toBe(5800);
  });

  it("rejects another customer's coupon code (Oliver HOME15)", async () => {
    const res = await quote(OLIVER, { items: items(["prd_001", 1]), couponCode: "HOME15" });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("COUPON_NOT_FOUND");
  });

  it("rejects a category coupon that matches no line, with a clear message", async () => {
    const res = await quote(AOIFE, { items: items(["prd_003", 1]), couponCode: "HOME15" });

    expect(res.status).toBe(422);
    expect(res.body.error).toEqual({ code: "COUPON_NOT_APPLICABLE", message: "This coupon applies to furniture only" });
  });

  it("matches coupon codes case-insensitively and ignores surrounding spaces", async () => {
    const res = await quote(AOIFE, { items: items(["prd_001", 1]), couponCode: " home15 " });

    expect(res.status).toBe(200);
    expect(res.body.coupon.code).toBe("HOME15");
  });

  it("rejects a coupon held by another order awaiting payment", async () => {
    await reserveCouponWithPendingOrder("cus_001", "WELCOME10");

    const res = await quote(OLIVER, { items: items(["prd_001", 1]), couponCode: "WELCOME10" });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("COUPON_IN_USE");
  });
});

describe("POST /api/orders/quote – read-only", () => {
  it("does not change stock, coupons or orders", async () => {
    const before = await snapshotMutableState();

    const res = await quote(AOIFE, { items: items(["prd_001", 2], ["prd_004", 1]), couponCode: "HOME15" });

    expect(res.status).toBe(200);
    expect(await snapshotMutableState()).toEqual(before);
  });
});
