import type { Category, Sale } from "../types";

const usdWhole = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

const usdCents = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Format integer cents as USD. Whole amounts stay clean, cents show when present. */
export function money(cents: number, options: { exact?: boolean; signed?: boolean } = {}): string {
  const exact = options.exact ?? false;
  const showCents = exact || Math.abs(cents) % 100 !== 0;
  const abs = Math.abs(cents);
  const formatted = showCents ? usdCents.format(abs / 100) : usdWhole.format(abs / 100);
  if (cents < 0) return `−${formatted}`;
  if (options.signed && cents > 0) return `+${formatted}`;
  return formatted;
}

/** Compact money for chart labels, e.g. $1.2k. */
export function moneyShort(cents: number): string {
  const dollars = cents / 100;
  if (dollars >= 1_000_000) return `$${(dollars / 1_000_000).toFixed(dollars >= 10_000_000 ? 0 : 1)}m`;
  if (dollars >= 1_000) return `$${(dollars / 1_000).toFixed(dollars >= 10_000 ? 0 : 1)}k`;
  return `$${Math.round(dollars)}`;
}

export interface ParsedAmount {
  cents: number | null;
  error: string | null;
}

/**
 * Parse a user-typed amount into integer cents without floating point maths.
 * Accepts "1,250.50", "$1250", "0.99".
 */
export function parseAmount(input: string): ParsedAmount {
  const cleaned = input.replace(/[$,\s]/g, "").trim();
  if (!cleaned) return { cents: null, error: null };
  if (!/^\d*\.?\d*$/.test(cleaned) || cleaned === ".") {
    return { cents: null, error: "Use numbers only, like 1250 or 1250.50" };
  }
  const [wholeRaw = "", fracRaw = ""] = cleaned.split(".");
  if (fracRaw.length > 2) return { cents: null, error: "Cents can have at most 2 digits." };
  const whole = wholeRaw === "" ? "0" : wholeRaw;
  if (whole.length > 9) return { cents: null, error: "That amount is too large." };
  const cents = Number(whole) * 100 + Number((fracRaw + "00").slice(0, 2));
  if (cents <= 0) return { cents: null, error: "Enter an amount greater than zero." };
  return { cents, error: null };
}

/** Format integer cents for an input field, e.g. 125050 -> "1,250.50". */
export function centsToInput(cents: number): string {
  const whole = Math.floor(cents / 100);
  const frac = cents % 100;
  return frac === 0 ? whole.toLocaleString("en-US") : `${whole.toLocaleString("en-US")}.${String(frac).padStart(2, "0")}`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

const DAY = 86_400_000;

function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Friendly label: Today, Yesterday, or "Mon, Dec 15". */
export function dayLabel(ts: number, now = Date.now()): string {
  const today = startOfDay(now);
  const target = startOfDay(ts);
  if (target === today) return "Today";
  if (target === today - DAY) return "Yesterday";
  const d = new Date(ts);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return d.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

export function timeLabel(ts: number): string {
  return new Date(ts).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

export function relativeDay(ts: number, now = Date.now()): string {
  const diff = startOfDay(now) - startOfDay(ts);
  if (diff === 0) return "Today";
  if (diff === DAY) return "Yesterday";
  if (diff > 0 && diff < 7 * DAY) return `${Math.round(diff / DAY)}d ago`;
  return dayLabel(ts, now);
}

/** YYYY-MM-DD in local time for <input type="date">. */
export function toDateInputValue(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Convert a date input value to a timestamp; today keeps the current time. */
export function fromDateInputValue(value: string, now = Date.now()): number {
  const [y, m, d] = value.split("-").map(Number);
  if (!y || !m || !d) return now;
  const picked = new Date(now);
  picked.setFullYear(y, m - 1, d);
  if (toDateInputValue(now) === value) return now;
  picked.setHours(12, 0, 0, 0);
  return picked.getTime();
}

export function clock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function validPin(pin: string): boolean {
  return /^\d{6}$/.test(pin);
}

export function pinLooksValid(pin: string): boolean {
  return validPin(pin);
}

export const CATEGORY_META: Record<Category, { label: string; short: string }> = {
  client: { label: "Client deal", short: "Client" },
  receipt: { label: "Receipt", short: "Receipt" },
  retainer: { label: "Retainer", short: "Retainer" },
  commission: { label: "Commission", short: "Commission" },
  other: { label: "Other", short: "Other" },
};

export const CATEGORY_ORDER: Category[] = ["client", "receipt", "retainer", "commission", "other"];

export function weekRangeLabel(now = Date.now()): string {
  const d = new Date(now);
  const day = (d.getDay() + 6) % 7;
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - day);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  const fmt = (x: Date) => x.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return `${fmt(start)} – ${fmt(end)}`;
}

export function monthLabel(now = Date.now()): string {
  return new Date(now).toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

export function isSaleOnDay(sale: Sale, dateKey: string, tzOffset = new Date().getTimezoneOffset()): boolean {
  const d = new Date(sale.occurredAt - tzOffset * 60_000);
  const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
  return key === dateKey;
}
