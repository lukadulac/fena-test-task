import request from "supertest";
import { UnrecoverableError } from "bullmq";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CUSTOMER_EMAIL_HEADER } from "@fena/shared";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { sendOrderConfirmation } from "../src/jobs/send-email.job";
import { emailProvider, TemporaryEmailError } from "../src/providers/email.provider";
import { renderInvoicePdf } from "../src/services/confirmation-email";
import { resetDatabase } from "./helpers/database";

vi.mock("../src/services/confirmation-email", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/services/confirmation-email")>();
  return { ...actual, renderInvoicePdf: vi.fn(actual.renderInvoicePdf) };
});

const OLIVER = "oliver.bennett@example.com";

const app = createApp();
let orderId: string;

const firstOfFive = { number: 1, maxAttempts: 5 };
const lastOfFive = { number: 5, maxAttempts: 5 };

function notification() {
  return prisma.notification.findUniqueOrThrow({ where: { orderId_type: { orderId, type: "ORDER_CONFIRMATION" } } });
}

function smtpError(code: number, message: string) {
  return Object.assign(new Error(message), { responseCode: code });
}

beforeEach(async () => {
  await resetDatabase();
  const placed = await request(app)
    .post("/api/orders")
    .set(CUSTOMER_EMAIL_HEADER, OLIVER)
    .send({ items: [{ productId: "prd_002", quantity: 1 }] });
  orderId = placed.body.id;
  await request(app).post(`/api/orders/${orderId}/payments`).set(CUSTOMER_EMAIL_HEADER, OLIVER).send({ outcome: "SUCCESS" });
});
afterEach(() => vi.restoreAllMocks());
afterAll(() => prisma.$disconnect());

describe("sendOrderConfirmation", () => {
  it("sends one email with the summary and the demo invoice, and marks the notification SENT", async () => {
    const send = vi.spyOn(emailProvider, "send").mockResolvedValue();

    expect(await sendOrderConfirmation(orderId, firstOfFive)).toBe("SENT");

    expect(send).toHaveBeenCalledTimes(1);
    const message = send.mock.calls[0]![0];
    expect(message).toMatchObject({ to: OLIVER, subject: "Order #1 confirmed" });
    expect(message.html).toContain("Ergonomic Office Chair");
    expect(message.attachments).toEqual([
      { filename: "invoice-DEMO-1.pdf", content: expect.any(Buffer), contentType: "application/pdf" },
    ]);
    expect(await notification()).toMatchObject({ status: "SENT", attempts: 1, lastError: null, sentAt: expect.any(Date) });
  });

  it("never sends a confirmation twice", async () => {
    const send = vi.spyOn(emailProvider, "send").mockResolvedValue();
    await sendOrderConfirmation(orderId, firstOfFive);

    expect(await sendOrderConfirmation(orderId, { number: 2, maxAttempts: 5 })).toBe("ALREADY_SENT");

    expect(send).toHaveBeenCalledTimes(1);
  });

  it("keeps a temporary failure PENDING and rethrows it, so the queue retries", async () => {
    vi.spyOn(emailProvider, "send").mockRejectedValue(new TemporaryEmailError("Simulated email outage"));

    await expect(sendOrderConfirmation(orderId, firstOfFive)).rejects.toThrow("Simulated email outage");

    expect(await notification()).toMatchObject({ status: "PENDING", attempts: 1, lastError: "Simulated email outage" });
  });

  it("treats an SMTP 4xx reply as temporary", async () => {
    vi.spyOn(emailProvider, "send").mockRejectedValue(smtpError(451, "451 Try again later"));

    await expect(sendOrderConfirmation(orderId, firstOfFive)).rejects.not.toBeInstanceOf(UnrecoverableError);

    expect((await notification()).status).toBe("PENDING");
  });

  it("marks the notification FAILED when the last attempt fails", async () => {
    vi.spyOn(emailProvider, "send").mockRejectedValue(new TemporaryEmailError("Simulated email outage"));

    await expect(sendOrderConfirmation(orderId, lastOfFive)).rejects.toThrow();

    expect(await notification()).toMatchObject({ status: "FAILED", attempts: 1 });
  });

  it("fails at once on a permanent SMTP error (mailbox does not exist) and stops retrying", async () => {
    vi.spyOn(emailProvider, "send").mockRejectedValue(smtpError(550, "550 5.1.1 Mailbox does not exist"));

    await expect(sendOrderConfirmation(orderId, firstOfFive)).rejects.toBeInstanceOf(UnrecoverableError);

    expect(await notification()).toMatchObject({ status: "FAILED", attempts: 1, lastError: "550 5.1.1 Mailbox does not exist" });
  });

  it("never changes the order when the email fails", async () => {
    vi.spyOn(emailProvider, "send").mockRejectedValue(smtpError(550, "550 Mailbox does not exist"));

    await expect(sendOrderConfirmation(orderId, firstOfFive)).rejects.toThrow();

    expect(await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).toMatchObject({
      paymentStatus: "PAID",
      orderStatus: "CONFIRMED",
    });
  });

  it("records a failure that happens before sending (e.g. the PDF cannot be rendered) and retries it", async () => {
    vi.mocked(renderInvoicePdf).mockRejectedValueOnce(new Error("PDF rendering failed"));
    const send = vi.spyOn(emailProvider, "send").mockResolvedValue();

    await expect(sendOrderConfirmation(orderId, firstOfFive)).rejects.toThrow("PDF rendering failed");

    expect(send).not.toHaveBeenCalled();
    expect(await notification()).toMatchObject({ status: "PENDING", attempts: 1, lastError: "PDF rendering failed" });
  });

  it("marks the notification FAILED when a failure before sending happens on the last attempt", async () => {
    vi.mocked(renderInvoicePdf).mockRejectedValueOnce(new Error("PDF rendering failed"));

    await expect(sendOrderConfirmation(orderId, lastOfFive)).rejects.toThrow("PDF rendering failed");

    expect(await notification()).toMatchObject({ status: "FAILED", attempts: 1, lastError: "PDF rendering failed" });
  });
});
