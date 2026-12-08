import { UnrecoverableError } from "bullmq";
import { prisma } from "../db";
import { type EmailMessage, emailProvider, isPermanentEmailFailure } from "../providers/email.provider";
import {
  type ConfirmationOrder,
  invoiceFileName,
  loadConfirmationOrder,
  renderConfirmationEmail,
  renderInvoicePdf,
} from "../services/confirmation-email";
import { ORDER_CONFIRMATION, REFUND_CONFIRMATION } from "../services/order.service";
import { renderRefundEmail } from "../services/refund-email";

export type SendResult = "SENT" | "ALREADY_SENT";

export interface Attempt {
  number: number;
  maxAttempts: number;
}

export async function sendOrderConfirmation(orderId: string, attempt: Attempt): Promise<SendResult> {
  return sendEmailNotification(orderId, ORDER_CONFIRMATION, attempt, async (order) => {
    const { subject, html } = renderConfirmationEmail(order);
    const invoice = await renderInvoicePdf(order);
    return {
      to: order.customer.email,
      subject,
      html,
      attachments: [{ filename: invoiceFileName(order), content: invoice, contentType: "application/pdf" }],
    };
  });
}

export async function sendRefundConfirmation(orderId: string, attempt: Attempt): Promise<SendResult> {
  return sendEmailNotification(orderId, REFUND_CONFIRMATION, attempt, async (order) => {
    const { subject, html } = renderRefundEmail(order);
    return { to: order.customer.email, subject, html, attachments: [] };
  });
}

async function sendEmailNotification(
  orderId: string,
  type: string,
  attempt: Attempt,
  compose: (order: ConfirmationOrder) => Promise<EmailMessage>,
): Promise<SendResult> {
  const notification = await prisma.notification.findUniqueOrThrow({
    where: { orderId_type: { orderId, type } },
  });
  if (notification.status === "SENT") return "ALREADY_SENT";

  try {
    const order = await loadConfirmationOrder(orderId);
    await emailProvider.send(await compose(order));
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
