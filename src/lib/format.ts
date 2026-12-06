export const APP_TIMEZONE = "Asia/Kolkata";

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const datePartsFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: APP_TIMEZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const dateTimePartsFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: APP_TIMEZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

function extractParts(
  formatter: Intl.DateTimeFormat,
  date: Date,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== "literal") {
      result[part.type] = part.value;
    }
  }
  return result;
}

/**
 * Formats a numeric amount in Indian Rupees (e.g. ₹1,23,456.78).
 */
export function formatINR(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === "") {
    return inrFormatter.format(0);
  }
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) {
    return inrFormatter.format(0);
  }
  return inrFormatter.format(num);
}

/**
 * Formats a business date (YYYY-MM-DD) or timestamp as DD-MM-YYYY in Asia/Kolkata.
 */
export function formatDateIN(
  input: Date | string | number | null | undefined,
): string {
  if (input === null || input === undefined || input === "") {
    return "";
  }
  if (typeof input === "string") {
    const trimmed = input.trim();
    const match = DATE_ONLY_REGEX.exec(trimmed);
    if (match) {
      const [, year, month, day] = match;
      return `${day}-${month}-${year}`;
    }
  }
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const parts = extractParts(datePartsFormatter, date);
  return `${parts.day}-${parts.month}-${parts.year}`;
}

/**
 * Formats a timestamp as DD-MM-YYYY, hh:mm am/pm in Asia/Kolkata.
 */
export function formatDateTimeIN(
  input: Date | string | number | null | undefined,
): string {
  if (input === null || input === undefined || input === "") {
    return "";
  }
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const parts = extractParts(dateTimePartsFormatter, date);
  const period = (parts.dayPeriod ?? "").toLowerCase();
  return `${parts.day}-${parts.month}-${parts.year}, ${parts.hour}:${parts.minute} ${period}`.trim();
}

/**
 * Returns the current business date (YYYY-MM-DD) in Asia/Kolkata.
 */
export function todayIST(now: Date = new Date()): string {
  const parts = extractParts(datePartsFormatter, now);
  return `${parts.year}-${parts.month}-${parts.day}`;
}
