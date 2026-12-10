import { formatDateIN, formatINR, todayIST } from "./format";

export interface WhatsAppOpenOrderLine {
  orderId: number;
  deliveryDate: Date | string | number;
  outstanding: number;
}

export interface WhatsAppRecentPayment {
  amount: number;
  paidOn: Date | string | number;
  mode?: string;
  reference?: string | null;
}

export interface WhatsAppAgeingSummary {
  bucket_0_7: number;
  bucket_8_15: number;
  bucket_16_30: number;
  bucket_30_plus: number;
}

export interface OutstandingWhatsAppMessageInput {
  customerName: string;
  balanceDue: number;
  asOfDate?: Date | string | number;
  recentPayment?: WhatsAppRecentPayment | null;
  openOrders?: WhatsAppOpenOrderLine[];
  ageing?: WhatsAppAgeingSummary | null;
}

/**
 * Normalizes an Indian phone number to digits-only with `91` country code
 * when a 10-digit (or `0`-prefixed 11-digit) Indian number is provided.
 * Returns null when no valid phone digits are present.
 */
export function normalizeIndianPhone(
  contact: string | null | undefined,
): string | null {
  if (!contact) return null;
  const digits = contact.replace(/\D/g, "");
  if (!digits) return null;

  if (digits.length === 10) {
    return `91${digits}`;
  }
  if (digits.length === 11 && digits.startsWith("0")) {
    return `91${digits.slice(1)}`;
  }
  if (digits.length === 12 && digits.startsWith("91")) {
    return digits;
  }
  if (digits.length === 14 && digits.startsWith("0091")) {
    return digits.slice(2);
  }
  if (digits.length >= 10 && digits.length <= 15) {
    return digits;
  }
  return null;
}

/**
 * Builds a WhatsApp click-to-share URL (`https://wa.me/...`) using normalized
 * Indian digits. Returns null if the customer has no valid contact number.
 */
export function buildWhatsAppInvoiceLink(
  contact: string | null | undefined,
  message: string,
): string | null {
  const phone = normalizeIndianPhone(contact);
  if (!phone) return null;
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

/**
 * Formats an outstanding dues / payment summary using a fixed template
 * with INR (`formatINR`) and `DD-MM-YYYY` (`formatDateIN`) conventions.
 * No GST invoice or tax breakdown is generated.
 */
export function formatOutstandingWhatsAppMessage(
  input: OutstandingWhatsAppMessageInput,
): string {
  const dateStr = formatDateIN(input.asOfDate ?? todayIST());
  const lines: string[] = [
    "Kairali Foods - Account Summary",
    `Customer: ${input.customerName.trim()}`,
    `Date: ${dateStr}`,
  ];

  if (input.recentPayment) {
    const p = input.recentPayment;
    const modeLabel = p.mode ? ` (${p.mode.toUpperCase()})` : "";
    const refLabel = p.reference?.trim() ? ` | Ref: ${p.reference.trim()}` : "";
    lines.push(
      `Payment Received: ${formatINR(p.amount)} on ${formatDateIN(p.paidOn)}${modeLabel}${refLabel}`,
    );
  }

  if (input.openOrders && input.openOrders.length > 0) {
    lines.push("Open Orders:");
    for (const order of input.openOrders) {
      lines.push(
        `- Order #${order.orderId} (${formatDateIN(order.deliveryDate)}): ${formatINR(order.outstanding)}`,
      );
    }
  }

  if (input.ageing) {
    lines.push(
      `Ageing: 0-7d ${formatINR(input.ageing.bucket_0_7)} | 8-15d ${formatINR(input.ageing.bucket_8_15)} | 16-30d ${formatINR(input.ageing.bucket_16_30)} | 30+d ${formatINR(input.ageing.bucket_30_plus)}`,
    );
  }

  const bal = Number(input.balanceDue);
  if (bal < 0) {
    lines.push(`Advance / Credit Balance: ${formatINR(Math.abs(bal))}`);
  } else if (bal === 0) {
    lines.push(`Total Outstanding Due: ${formatINR(0)} (Settled)`);
  } else {
    lines.push(`Total Outstanding Due: ${formatINR(bal)}`);
  }

  lines.push("Thank you for your business.");
  return lines.join("\n");
}
