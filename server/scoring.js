/**
 * All date maths is done against a client supplied timezone offset
 * (JavaScript's `Date#getTimezoneOffset()`: minutes west of UTC).
 * This keeps "today" and "this month" aligned with the phone, not the server.
 */

export const CATEGORIES = ["client", "receipt", "retainer", "commission", "other"];
export const CATEGORY_LABELS = {
  client: "Client deal",
  receipt: "Receipt",
  retainer: "Retainer",
  commission: "Commission",
  other: "Other",
};

export function normalizeTzOffset(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(-840, Math.min(840, Math.round(n)));
}

function localDate(ms, offset) {
  return new Date(ms - offset * 60_000);
}

export function dayKey(ms, offset) {
  const d = localDate(ms, offset);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function startOfLocalDay(ms, offset) {
  const d = localDate(ms, offset);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) + offset * 60_000;
}

export function startOfLocalWeek(ms, offset) {
  const start = startOfLocalDay(ms, offset);
  const d = localDate(start, offset);
  const daysSinceMonday = (d.getUTCDay() + 6) % 7;
  return start - daysSinceMonday * 86_400_000;
}

export function startOfLocalMonth(ms, offset) {
  const d = localDate(ms, offset);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) + offset * 60_000;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/**
 * Build the private scorecard for one person's sales.
 * Every figure here is derived — cents are always integers.
 */
export function summarizeSales(rows, offset, now = Date.now()) {
  // Accept both raw SQLite rows (snake_case) and serialized sales (camelCase).
  const sales = rows.map((row) => (row.occurredAt === undefined ? serializeSale(row) : row));
  const todayStart = startOfLocalDay(now, offset);
  const tomorrowStart = todayStart + 86_400_000;
  const weekStart = startOfLocalWeek(now, offset);
  const monthStart = startOfLocalMonth(now, offset);

  let today = 0;
  let week = 0;
  let month = 0;
  let allTime = 0;
  let dealsMonth = 0;
  let dealsAllTime = 0;
  const dailyTotals = new Map();

  for (const sale of sales) {
    const amount = sale.amountCents;
    const at = sale.occurredAt;
    allTime += amount;
    dealsAllTime += 1;
    if (at >= todayStart && at < tomorrowStart) today += amount;
    if (at >= weekStart && at < tomorrowStart) week += amount;
    if (at >= monthStart && at < tomorrowStart) {
      month += amount;
      dealsMonth += 1;
    }
    const key = dayKey(at, offset);
    dailyTotals.set(key, (dailyTotals.get(key) ?? 0) + amount);
  }

  // Last 7 local days, oldest first, including today.
  const daily = [];
  for (let i = 6; i >= 0; i -= 1) {
    const dayStart = todayStart - i * 86_400_000;
    const key = dayKey(dayStart, offset);
    const d = localDate(dayStart, offset);
    daily.push({
      dateKey: key,
      label: WEEKDAYS[d.getUTCDay()],
      dayNumber: d.getUTCDate(),
      amountCents: dailyTotals.get(key) ?? 0,
      isToday: i === 0,
    });
  }

  let bestDayCents = 0;
  let bestDayKey = null;
  for (const [key, amount] of dailyTotals) {
    if (key < dayKey(monthStart, offset)) continue;
    if (amount > bestDayCents) {
      bestDayCents = amount;
      bestDayKey = key;
    }
  }

  // Current streak: consecutive days with at least one sale, allowing today
  // to still be "in progress" (yesterday starts the streak until today lands).
  let streak = 0;
  let cursor = dailyTotals.has(dayKey(now, offset)) ? todayStart : todayStart - 86_400_000;
  if (!dailyTotals.has(dayKey(now, offset)) && !dailyTotals.has(dayKey(cursor, offset))) {
    cursor = -Infinity;
  }
  while (Number.isFinite(cursor) && dailyTotals.has(dayKey(cursor, offset))) {
    streak += 1;
    cursor -= 86_400_000;
  }

  return {
    todayCents: today,
    weekCents: week,
    monthCents: month,
    allTimeCents: allTime,
    dealsMonth,
    dealsAllTime,
    avgSaleCents: dealsMonth > 0 ? Math.round(month / dealsMonth) : 0,
    bestDayCents,
    bestDayKey,
    streak,
    daily,
  };
}

/** Public shape of a sale sent to its owner only. */
export function serializeSale(row) {
  return {
    id: row.id,
    amountCents: row.amount_cents,
    note: row.note,
    category: row.category,
    occurredAt: row.occurred_at,
    createdAt: row.created_at,
  };
}
