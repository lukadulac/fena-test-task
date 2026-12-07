import { UnrecoverableError } from "bullmq";
import { prisma } from "../db";
import { emailProvider, isPermanentEmailFailure } from "../providers/email.provider";
import {
  invoiceFileName,
  loadConfirmationOrder,
  renderConfirmationEmail,
  renderInvoicePdf,
} from "../services/confirmation-email";
import { ORDER_CONFIRMATION } from "../services/order.service";

export interface Attempt {
  number: number;
  maxAttempts: number;
}

export async function sendOrderConfirmation(orderId: string, attempt: Attempt): Promise<"SENT" | "ALREADY_SENT"> {
  const notification = await prisma.notification.findUniqueOrThrow({
    where: { orderId_type: { orderId, type: ORDER_CONFIRMATION } },
  });
  if (notification.status === "SENT") return "ALREADY_SENT";

  try {
    const order = await loadConfirmationOrder(orderId);
    const { subject, html } = renderConfirmationEmail(order);
    const invoice = await renderInvoicePdf(order);
    await emailProvider.send({
      to: order.customer.email,
      subject,
      html,
      attachments: [{ filename: invoiceFileName(order), content: invoice, contentType: "application/pdf" }],
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const permanent = isPermanentEmailFailure(error);
    const lastAttempt = attempt.number >= attempt.maxAttempts;

    await prisma.notification.update({
      where: { id: notification.id },
      data: { attempts: { increment: 1 }, lastError: reason, status: permanent || lastAttempt ? "FAILED" : "PENDING" },
    });

    if (permanent) throw new UnrecoverableError(reason);
    throw error;
  }

  await prisma.notification.update({
    where: { id: notification.id },
    data: { status: "SENT", sentAt: new Date(), attempts: { increment: 1 }, lastError: null },
  });
  return "SENT";
}
