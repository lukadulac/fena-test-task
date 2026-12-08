import {
  type ConfirmationOrder,
  couponHtml,
  DEMO_SELLER,
  escapeHtml,
  formatDate,
  formatMoney,
  renderOrderLinesHtml,
} from "./confirmation-email";

export function renderRefundEmail(order: ConfirmationOrder): { subject: string; html: string } {
  const money = (minor: number) => formatMoney(minor, order.currency, order.deliveryCountry);

  const html = `<!doctype html>
<html><body style="font-family:Arial,sans-serif;color:#222;max-width:640px">
  <h2>Your refund is complete</h2>
  <p>Hi ${escapeHtml(order.customer.name)},</p>
  <p>We have refunded order <strong>#${order.number}</strong> in full on ${formatDate(order.refundedAt ?? new Date(), order.deliveryCountry)}.</p>
  <p style="font-size:18px">Amount refunded: <strong>${money(order.totalMinor)}</strong></p>
  ${renderOrderLinesHtml(order)}
  ${couponHtml(order, " was used for this order and is not returned.")}
  <p>The money is returned to the payment method you used.</p>
  <p style="color:#777;font-size:12px">${DEMO_SELLER.name} – demo shop for a technical assessment.</p>
</body></html>`;

  return { subject: `Refund for order #${order.number}`, html };
}
