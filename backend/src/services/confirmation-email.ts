import PDFDocument from "pdfkit";
import type { Country, Currency, Customer, Order, OrderItem } from "@fena/database";
import { prisma } from "../db";

export type ConfirmationOrder = Order & { items: OrderItem[]; customer: Customer };

export const DEMO_SELLER = {
  name: "Fena Demo Shop Ltd",
  address: "1 Demo Street, London",
  vatNumber: "GB000000000 (demo)",
};

const LOCALE: Record<Country, string> = { GB: "en-GB", IE: "en-IE" };
const TIME_ZONE: Record<Country, string> = { GB: "Europe/London", IE: "Europe/Dublin" };

export async function loadConfirmationOrder(orderId: string): Promise<ConfirmationOrder> {
  return prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    include: { items: { orderBy: { productId: "asc" } }, customer: true },
  });
}

export function formatMoney(minor: number, currency: Currency, country: Country): string {
  return new Intl.NumberFormat(LOCALE[country], { style: "currency", currency }).format(minor / 100);
}

export function formatDate(date: Date, country: Country): string {
  return new Intl.DateTimeFormat(LOCALE[country], { dateStyle: "long", timeZone: TIME_ZONE[country] }).format(date);
}

export function vatPercent(order: ConfirmationOrder): string {
  return `${order.vatRateBps / 100}%`;
}

function invoiceNumber(order: ConfirmationOrder): string {
  return `DEMO-${order.number}`;
}

export function invoiceFileName(order: ConfirmationOrder): string {
  return `invoice-${invoiceNumber(order)}.pdf`;
}

export function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function couponHtml(order: ConfirmationOrder, note = ""): string {
  if (!order.couponCode) return "";
  const scope = order.couponCategory ? ` ${order.couponCategory}` : "";
  return `<p>Coupon <strong>${escapeHtml(order.couponCode)}</strong> (${order.couponPercentage}% off${scope})${note}</p>`;
}

export function renderOrderLinesHtml(order: ConfirmationOrder): string {
  const money = (minor: number) => formatMoney(minor, order.currency, order.deliveryCountry);
  const cell = 'style="padding:6px 8px;border-bottom:1px solid #ddd"';
  const right = 'style="padding:6px 8px;border-bottom:1px solid #ddd;text-align:right"';

  const rows = order.items
    .map(
      (item) => `<tr>
        <td ${cell}>${escapeHtml(item.productName)}</td>
        <td ${right}>${item.quantity}</td>
        <td ${right}>${money(item.unitPriceMinor)}</td>
        <td ${right}>${item.discountMinor > 0 ? `−${money(item.discountMinor)}` : "–"}</td>
        <td ${right}>${money(item.vatMinor)}</td>
        <td ${right}>${money(item.totalMinor)}</td>
      </tr>`,
    )
    .join("");

  return `<table style="border-collapse:collapse;width:100%">
    <thead><tr>
      <th ${cell}>Product</th><th ${right}>Qty</th><th ${right}>Unit price</th>
      <th ${right}>Discount</th><th ${right}>VAT</th><th ${right}>Total</th>
    </tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <p>Net ${money(order.netMinor)} · Discount ${money(order.discountMinor)} · VAT (${vatPercent(order)}) ${money(order.vatMinor)}</p>`;
}

export function renderConfirmationEmail(order: ConfirmationOrder): { subject: string; html: string } {
  const money = (minor: number) => formatMoney(minor, order.currency, order.deliveryCountry);

  const html = `<!doctype html>
<html><body style="font-family:Arial,sans-serif;color:#222;max-width:640px">
  <h2>Thank you for your order</h2>
  <p>Hi ${escapeHtml(order.customer.name)},</p>
  <p>Your payment for order <strong>#${order.number}</strong> was received on ${formatDate(order.paidAt ?? order.createdAt, order.deliveryCountry)}.</p>
  ${renderOrderLinesHtml(order)}
  ${couponHtml(order)}
  <p style="font-size:18px">Total paid: <strong>${money(order.totalMinor)}</strong></p>
  <p>The invoice is attached.</p>
  <p style="color:#777;font-size:12px">${DEMO_SELLER.name} – demo shop for a technical assessment.</p>
</body></html>`;

  return { subject: `Order #${order.number} confirmed`, html };
}

export function renderInvoicePdf(order: ConfirmationOrder): Promise<Buffer> {
  const money = (minor: number) => formatMoney(minor, order.currency, order.deliveryCountry);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 50,
      info: { Title: `DEMO INVOICE ${invoiceNumber(order)}`, Author: DEMO_SELLER.name },
    });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.fontSize(20).font("Helvetica-Bold").text("DEMO INVOICE – not a VAT invoice");
    doc.moveDown(0.5).fontSize(10).font("Helvetica");
    doc.text(DEMO_SELLER.name).text(DEMO_SELLER.address).text(`VAT no. ${DEMO_SELLER.vatNumber}`);

    doc.moveDown();
    doc.text(`Invoice number: ${invoiceNumber(order)}`);
    doc.text(`Date: ${formatDate(order.paidAt ?? order.createdAt, order.deliveryCountry)}`);
    doc.text(`Order: #${order.number}`);

    doc.moveDown();
    doc.font("Helvetica-Bold").text("Bill to");
    doc.font("Helvetica").text(order.customer.name).text(order.customer.email).text(`Delivery country: ${order.deliveryCountry}`);

    const headers = ["Product", "Qty", "Unit price", "Discount", "VAT", "Total"];
    const pageBottom = doc.page.height - doc.page.margins.bottom;
    let y = doc.y + 14;
    y += drawTableRow(doc, headers, y, true);
    for (const item of order.items) {
      const values = [
        item.productName,
        String(item.quantity),
        money(item.unitPriceMinor),
        item.discountMinor > 0 ? `-${money(item.discountMinor)}` : "-",
        money(item.vatMinor),
        money(item.totalMinor),
      ];
      if (y + tableRowHeight(doc, values, false) > pageBottom) {
        doc.addPage();
        y = doc.page.margins.top;
        y += drawTableRow(doc, headers, y, true);
      }
      y += drawTableRow(doc, values, y, false);
    }
    doc.x = doc.page.margins.left;
    doc.y = y;

    doc.moveDown(1);
    if (order.couponCode) doc.text(`Coupon ${order.couponCode} (${order.couponPercentage}%)`);
    doc.text(`Net: ${money(order.netMinor)}`);
    doc.text(`Discount: ${money(order.discountMinor)}`);
    doc.text(`VAT (${vatPercent(order)}): ${money(order.vatMinor)}`);
    doc.font("Helvetica-Bold").fontSize(12).text(`Total paid: ${money(order.totalMinor)}`);

    doc.moveDown(2).font("Helvetica").fontSize(8).fillColor("#777");
    doc.text("This is a demo document generated for a technical assessment. It is not a valid VAT invoice.");

    doc.end();
  });
}

const TABLE_COLUMNS = [
  { x: 50, width: 190 },
  { x: 250, width: 35 },
  { x: 290, width: 65 },
  { x: 360, width: 65 },
  { x: 430, width: 55 },
  { x: 490, width: 60 },
];
const TABLE_ROW_GAP = 6;

function tableRowHeight(doc: PDFKit.PDFDocument, values: string[], bold: boolean): number {
  doc.font(bold ? "Helvetica-Bold" : "Helvetica");
  const heights = values.map((value, index) => doc.heightOfString(value, { width: TABLE_COLUMNS[index]!.width }));
  return Math.max(...heights) + TABLE_ROW_GAP;
}

function drawTableRow(doc: PDFKit.PDFDocument, values: string[], y: number, bold: boolean): number {
  const height = tableRowHeight(doc, values, bold);
  values.forEach((value, index) => {
    const column = TABLE_COLUMNS[index]!;
    doc.text(value, column.x, y, { width: column.width });
  });
  return height;
}
