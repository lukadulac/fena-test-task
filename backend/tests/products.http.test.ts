import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { CUSTOMER_EMAIL_HEADER, type CatalogProduct } from "@fena/shared";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { resetDatabase } from "./helpers/database";

const OLIVER = "oliver.bennett@example.com";
const HARRY = "harry.clarke@example.com";

const app = createApp();

function products(email: string | null) {
  const req = request(app).get("/api/products");
  if (email !== null) req.set(CUSTOMER_EMAIL_HEADER, email);
  return req;
}

function byId(body: { products: CatalogProduct[] }, id: string) {
  return body.products.find((product) => product.id === id);
}

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

describe("GET /api/products", () => {
  it("returns every product with VAT-inclusive prices in the customer's currency", async () => {
    const res = await products(OLIVER);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ currency: "GBP", vatRateBps: 2000 });
    expect(res.body.products.map((product: CatalogProduct) => product.id)).toEqual([
      "prd_001", "prd_002", "prd_003", "prd_004", "prd_005", "prd_006", "prd_007", "prd_008", "prd_009", "prd_010",
    ]);
    expect(byId(res.body, "prd_001")).toEqual({
      id: "prd_001",
      name: "Oak Dining Table",
      shortDescription: "Solid oak table, seats six.",
      category: "furniture",
      availability: "IN_STOCK",
      unitPriceInclVatMinor: 65880,
      stockLeft: null,
    });
    expect(byId(res.body, "prd_010")?.unitPriceInclVatMinor).toBe(400);
  });

  it("marks each availability case", async () => {
    const res = await products(OLIVER);

    expect(byId(res.body, "prd_006")).toMatchObject({ availability: "NOT_AVAILABLE_IN_REGION", unitPriceInclVatMinor: null, stockLeft: null });
    expect(byId(res.body, "prd_007")).toMatchObject({ availability: "OUT_OF_STOCK", unitPriceInclVatMinor: 14399, stockLeft: null });
    expect(byId(res.body, "prd_008")).toMatchObject({ availability: "BACKORDER", unitPriceInclVatMinor: 155880, stockLeft: null });
    expect(byId(res.body, "prd_004")).toMatchObject({ availability: "IN_STOCK", stockLeft: 1 });
    expect(byId(res.body, "prd_009")).toMatchObject({ availability: "IN_STOCK", stockLeft: null });
  });

  it("shows stockLeft only for 1–5 units", async () => {
    await prisma.product.update({ where: { id: "prd_001" }, data: { inStock: 5 } });
    await prisma.product.update({ where: { id: "prd_002" }, data: { inStock: 6 } });

    const res = await products(OLIVER);

    expect(byId(res.body, "prd_001")?.stockLeft).toBe(5);
    expect(byId(res.body, "prd_002")?.stockLeft).toBeNull();
  });

  it("does not show stockLeft for a product that can be backordered without limit", async () => {
    await prisma.product.update({ where: { id: "prd_008" }, data: { inStock: 3 } });

    const res = await products(OLIVER);

    expect(byId(res.body, "prd_008")).toMatchObject({ availability: "IN_STOCK", stockLeft: null });
  });

  it("keeps a backordered product orderable when its stock is below zero", async () => {
    await prisma.product.update({ where: { id: "prd_008" }, data: { inStock: -3 } });

    const res = await products(OLIVER);

    expect(byId(res.body, "prd_008")).toMatchObject({ availability: "BACKORDER", stockLeft: null });
  });

  it("uses the order currency and the delivery country's VAT independently (Harry GB/EUR)", async () => {
    const res = await products(HARRY);

    expect(res.body).toMatchObject({ currency: "EUR", vatRateBps: 2000 });
    expect(byId(res.body, "prd_003")?.unitPriceInclVatMinor).toBe(34799);
    expect(byId(res.body, "prd_006")).toMatchObject({ availability: "IN_STOCK", unitPriceInclVatMinor: 7194 });
    expect(byId(res.body, "prd_005")).toMatchObject({ availability: "NOT_AVAILABLE_IN_REGION", unitPriceInclVatMinor: null });
  });

  it("rejects a missing header (400) and an unknown email (404)", async () => {
    expect((await products(null)).status).toBe(400);

    const unknown = await products("nobody@example.com");
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe("CUSTOMER_NOT_FOUND");
  });
});
