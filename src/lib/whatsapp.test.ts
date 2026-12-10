import { describe, expect, it } from "vitest";
import { formatDateIN, formatINR } from "./format";
import {
  buildWhatsAppInvoiceLink,
  formatOutstandingWhatsAppMessage,
  normalizeIndianPhone,
} from "./whatsapp";

describe("normalizeIndianPhone", () => {
  it("prefixes 91 to 10-digit Indian numbers", () => {
    expect(normalizeIndianPhone("9876543210")).toBe("919876543210");
    expect(normalizeIndianPhone("98765-43210")).toBe("919876543210");
  });

  it("handles leading 0 and +91 prefixes cleanly", () => {
    expect(normalizeIndianPhone("09876543210")).toBe("919876543210");
    expect(normalizeIndianPhone("+91 98765 43210")).toBe("919876543210");
    expect(normalizeIndianPhone("00919876543210")).toBe("919876543210");
  });

  it("returns null for missing or invalid contacts", () => {
    expect(normalizeIndianPhone(null)).toBeNull();
    expect(normalizeIndianPhone("")).toBeNull();
    expect(normalizeIndianPhone("12345")).toBeNull();
  });
});

describe("buildWhatsAppInvoiceLink", () => {
  it("builds a wa.me link with normalized 91 digits and URL-encoded message", () => {
    const href = buildWhatsAppInvoiceLink(
      "98765 43210",
      "Hello Kairali\nDue: ₹500.00",
    );
    expect(href).toBe(
      `https://wa.me/919876543210?text=${encodeURIComponent("Hello Kairali\nDue: ₹500.00")}`,
    );
  });

  it("returns null when contact has no valid digits", () => {
    expect(buildWhatsAppInvoiceLink(null, "Hi")).toBeNull();
    expect(buildWhatsAppInvoiceLink("N/A", "Hi")).toBeNull();
  });
});

describe("formatOutstandingWhatsAppMessage", () => {
  it("formats outstanding dues with INR, DD-MM-YYYY, recent payment, and ageing without GST invoice wording", () => {
    const msg = formatOutstandingWhatsAppMessage({
      customerName: "Hotel Sagar",
      balanceDue: 12500.5,
      asOfDate: "2026-12-06",
      recentPayment: {
        amount: 2000,
        paidOn: "2026-12-05",
        mode: "cash",
        reference: "REC-101",
      },
      openOrders: [
        { orderId: 42, deliveryDate: "2026-12-04", outstanding: 4500 },
      ],
      ageing: {
        bucket_0_7: 4500,
        bucket_8_15: 8000.5,
        bucket_16_30: 0,
        bucket_30_plus: 0,
      },
    });

    expect(msg).toContain("Kairali Foods - Account Summary");
    expect(msg).toContain("Customer: Hotel Sagar");
    expect(msg).toContain(`Date: ${formatDateIN("2026-12-06")}`);
    expect(msg).toContain("06-12-2026");
    expect(msg).toContain(
      `Payment Received: ${formatINR(2000)} on 05-12-2026 (CASH) | Ref: REC-101`,
    );
    expect(msg).toContain(`Order #42 (04-12-2026): ${formatINR(4500)}`);
    expect(msg).toContain(`Total Outstanding Due: ${formatINR(12500.5)}`);
    expect(msg.toLowerCase()).not.toContain("gst invoice");
    expect(msg.toLowerCase()).not.toContain("tax invoice");
  });

  it("handles zero and negative (advance) balances cleanly", () => {
    const settled = formatOutstandingWhatsAppMessage({
      customerName: "Sri Bakery",
      balanceDue: 0,
      asOfDate: "2026-12-06",
    });
    expect(settled).toContain(`Total Outstanding Due: ${formatINR(0)} (Settled)`);

    const advance = formatOutstandingWhatsAppMessage({
      customerName: "Sri Bakery",
      balanceDue: -350,
      asOfDate: "2026-12-06",
    });
    expect(advance).toContain(`Advance / Credit Balance: ${formatINR(350)}`);
  });
});
