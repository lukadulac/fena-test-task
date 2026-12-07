import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CUSTOMER_EMAIL_HEADER } from "@fena/shared";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
import {
  formatMoney,
  invoiceFileName,
  loadConfirmationOrder,
  renderConfirmationEmail,
  renderInvoicePdf,
  type ConfirmationOrder,
} from "../src/services/confirmation-email";
import { resetDatabase } from "./helpers/database";

const AOIFE = "aoife.murphy@example.com";

const app = createApp();
let order: ConfirmationOrder;

beforeAll(async () => {
  await resetDatabase();
  await prisma.customer.update({ where: { id: "cus_002" }, data: { name: "Aoife <Murphy> & Co" } });
  const placed = await request(app)
    .post("/api/orders")
    .set(CUSTOMER_EMAIL_HEADER, AOIFE)
    .send({ items: [{ productId: "prd_001", quantity: 1 }, { productId: "prd_003", quantity: 1 }], couponCode: "HOME15" });
  await request(app).post(`/api/orders/${placed.body.id}/payments`).set(CUSTOMER_EMAIL_HEADER, AOIFE).send({ outcome: "SUCCESS" });
  order = await loadConfirmationOrder(placed.body.id);
});
afterAll(() => prisma.$disconnect());

describe("formatMoney", () => {
  it("formats integer minor units in the order currency", () => {
    expect(formatMoney(103522, "EUR", "IE")).toBe("€1,035.22");
    expect(formatMoney(22798, "GBP", "GB")).toBe("£227.98");
    expect(formatMoney(34799, "EUR", "GB")).toBe("€347.99");
  });
});

describe("renderConfirmationEmail", () => {
  it("has the order number in the subject", () => {
    expect(renderConfirmationEmail(order).subject).toBe("Order #1 confirmed");
  });

  it("summarises the order: products, quantities, coupon, VAT and total", () => {
    const { html } = renderConfirmationEmail(order);

    expect(html).toContain("Oak Dining Table");
    expect(html).toContain("Noise-Cancelling Headphones");
    expect(html).toContain("HOME15");
    expect(html).toContain("23%");
    expect(html).toContain("€193.58");
    expect(html).toContain("€1,035.22");
    expect(html).toContain("The invoice is attached.");
  });

  it("escapes customer-provided text", () => {
    const { html } = renderConfirmationEmail(order);

    expect(html).toContain("Aoife &lt;Murphy&gt; &amp; Co");
    expect(html).not.toContain("<Murphy>");
  });
});

describe("renderInvoicePdf", () => {
  it("produces a PDF named after the demo invoice number", async () => {
    const pdf = await renderInvoicePdf(order);

    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    expect(pdf.length).toBeGreaterThan(1_000);
    expect(pdf.toString("latin1")).toContain("DEMO INVOICE DEMO-1");
    expect(invoiceFileName(order)).toBe("invoice-DEMO-1.pdf");
  });

  it("continues the table on a new page for a long order with long product names", async () => {
    const longOrder: ConfirmationOrder = {
      ...order,
      items: Array.from({ length: 50 }, (_, index) => ({
        ...order.items[0]!,
        id: `item-${index}`,
        productId: `prd_${index}`,
        productName: `Extra long product name number ${index} that does not fit on one line of the invoice table`,
      })),
    };

    const pdf = await renderInvoicePdf(longOrder);
    const pages = pdf.toString("latin1").match(/\/Type \/Page\b(?!s)/g) ?? [];

    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.length).toBeLessThanOrEqual(5);
  });
});
