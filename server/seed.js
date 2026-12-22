import { hashSecret, newId } from "./auth.js";
import { dayKey, startOfLocalDay } from "./scoring.js";

export const DEMO = {
  duoId: "demo-duo",
  duoName: "Studio Showdown",
  inviteCode: "DUO2026",
  members: {
    alex: {
      id: "demo-alex",
      name: "Alex Rivera",
      email: "alex@tandem.demo",
      password: "tandem-demo",
      pin: "246810",
    },
    sam: {
      id: "demo-sam",
      name: "Sam Okafor",
      email: "sam@tandem.demo",
      password: "tandem-demo",
      pin: "135790",
    },
  },
};

const DAY = 86_400_000;

const ALEX_ENTRIES = [
  [0, 11, 125000, "Northwind — brand sprint", "client", 1],
  [0, 8, 48000, "Retainer — Lumen Co.", "retainer", 0],
  [1, 15, 92000, "Website audit — Kite Labs", "client", 0],
  [2, 12, 34000, "Receipt #1042 — Studio M", "receipt", 0],
  [3, 16, 168000, "E-commerce build — June & Co.", "client", 0],
  [5, 10, 21000, "Receipt #1038 — Print bar", "receipt", 0],
  [6, 14, 76000, "SEO retainer — Harbor", "retainer", 0],
  [8, 13, 140000, "Landing page — Fable", "client", 0],
  [10, 11, 35000, "Ad creative — Nook", "commission", 0],
  [12, 17, 210000, "Product launch — Vela", "client", 0],
  [15, 9, 52000, "Consulting — Brightside", "client", 0],
  [18, 15, 89000, "Pitch deck — Common", "client", 0],
  [21, 12, 43000, "Receipt #1021 — Studio M", "receipt", 0],
  [27, 14, 120000, "Retainer — Northwind", "retainer", 0],
];

const SAM_ENTRIES = [
  [0, 12, 164000, "Vela — conversion sprint", "client", 1],
  [0, 9, 27500, "Receipt #2214 — Paper & Post", "receipt", 0],
  [1, 16, 54000, "Retainer — Nook", "retainer", 0],
  [1, 11, 36000, "Receipt #2209 — Courier", "receipt", 0],
  [2, 14, 112000, "Shopify migration — Kite Labs", "client", 0],
  [4, 10, 78000, "Email flows — Harbor", "client", 0],
  [5, 13, 24000, "Receipt #2201 — Print bar", "receipt", 0],
  [7, 15, 135000, "Brand identity — Fable", "client", 0],
  [9, 12, 46000, "Consulting — Lumen Co.", "client", 0],
  [11, 16, 95000, "Sales page — June & Co.", "client", 0],
  [13, 11, 32000, "Receipt #2190 — Studio M", "receipt", 0],
  [16, 14, 105000, "Funnel audit — Vela", "client", 0],
  [20, 10, 61000, "Retainer — Brightside", "retainer", 0],
  [26, 15, 84000, "Webinar launch — Common", "client", 0],
];

/**
 * Seed the demo duo with a live, close race. Demo data is refreshed whenever
 * its newest entry is from a previous day, so the showcase always feels current.
 */
export function ensureDemoData(db, now = Date.now()) {
  const offset = new Date(now).getTimezoneOffset();
  let duo = db.prepare("SELECT * FROM duos WHERE id = ?").get(DEMO.duoId);

  if (!duo) {
    db.prepare(
      "INSERT INTO duos (id, name, invite_code, is_demo, created_at) VALUES (?, ?, ?, 1, ?)",
    ).run(DEMO.duoId, DEMO.duoName, DEMO.inviteCode, now);
    for (const member of Object.values(DEMO.members)) {
      db.prepare(
        `INSERT INTO users (id, duo_id, name, email, password_hash, reveal_pin_hash, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        member.id,
        DEMO.duoId,
        member.name,
        member.email,
        hashSecret(member.password),
        hashSecret(member.pin),
        now,
      );
    }
    duo = db.prepare("SELECT * FROM duos WHERE id = ?").get(DEMO.duoId);
  }

  const latest = db
    .prepare("SELECT MAX(occurred_at) AS latest FROM sales WHERE duo_id = ?")
    .get(DEMO.duoId);

  const needsSeed =
    !latest?.latest || dayKey(latest.latest, offset) !== dayKey(now, offset);

  if (needsSeed) seedDemoSales(db, now, offset);
}

function seedDemoSales(db, now, offset) {
  db.prepare("DELETE FROM sales WHERE duo_id = ?").run(DEMO.duoId);
  const insert = db.prepare(
    `INSERT INTO sales (id, user_id, duo_id, amount_cents, note, category, occurred_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  for (const [role, entries] of [
    ["alex", ALEX_ENTRIES],
    ["sam", SAM_ENTRIES],
  ]) {
    const userId = DEMO.members[role].id;
    let todayCount = 0;
    for (const [daysAgo, hour, amountCents, note, category] of entries) {
      let occurredAt;
      if (daysAgo === 0) {
        // Recent "today" entries: 30 and 65 minutes ago, so they stay in the past.
        todayCount += 1;
        occurredAt = now - (todayCount * 35 - 5) * 60_000;
      } else {
        occurredAt = startOfLocalDay(now - daysAgo * DAY, offset) + hour * 3_600_000;
      }
      insert.run(
        newId(),
        userId,
        DEMO.duoId,
        amountCents,
        note,
        category,
        occurredAt,
        occurredAt,
      );
    }
  }
}
