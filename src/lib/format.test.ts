import { describe, expect, it } from "vitest";
import {
  APP_TIMEZONE,
  formatDateIN,
  formatDateTimeIN,
  formatINR,
  todayIST,
} from "./format";

describe("formatINR", () => {
  it("formats Indian numbering with 2 decimal places", () => {
    expect(formatINR(0)).toBe("₹0.00");
    expect(formatINR(1234.5)).toBe("₹1,234.50");
    expect(formatINR(123456.78)).toBe("₹1,23,456.78");
    expect(formatINR("2500000")).toBe("₹25,00,000.00");
  });

  it("handles negative, nullish, and non-numeric inputs safely", () => {
    expect(formatINR(-500)).toBe("-₹500.00");
    expect(formatINR(null)).toBe("₹0.00");
    expect(formatINR(undefined)).toBe("₹0.00");
    expect(formatINR("not-a-number")).toBe("₹0.00");
  });
});

describe("formatDateIN & Asia/Kolkata", () => {
  it("uses Asia/Kolkata timezone", () => {
    expect(APP_TIMEZONE).toBe("Asia/Kolkata");
  });

  it("formats YYYY-MM-DD business dates as DD-MM-YYYY without TZ shift", () => {
    expect(formatDateIN("2026-12-06")).toBe("06-12-2026");
    expect(formatDateIN("2026-01-05")).toBe("05-01-2026");
  });

  it("converts UTC timestamps across midnight into IST DD-MM-YYYY", () => {
    // 20:00 UTC on Dec 5 = 01:30 IST on Dec 6
    expect(formatDateIN("2026-12-05T20:00:00Z")).toBe("06-12-2026");
    expect(formatDateTimeIN("2026-12-05T20:00:00Z")).toBe(
      "06-12-2026, 01:30 am",
    );
  });

  it("returns empty string for invalid or empty dates", () => {
    expect(formatDateIN(null)).toBe("");
    expect(formatDateIN("")).toBe("");
    expect(formatDateIN("invalid")).toBe("");
    expect(formatDateTimeIN("invalid")).toBe("");
  });

  it("computes todayIST in YYYY-MM-DD for Asia/Kolkata", () => {
    expect(todayIST(new Date("2026-12-05T20:00:00Z"))).toBe("2026-12-06");
  });
});
