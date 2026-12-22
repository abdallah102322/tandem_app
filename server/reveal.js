import { verifySecret } from "./auth.js";
import { serializeSale, summarizeSales } from "./scoring.js";

export const ARM_WINDOW_MS = 90_000;
export const OPEN_WINDOW_MS = 10 * 60_000;
const RECENT_LIMIT = 5;

/**
 * The two-key reveal state machine, one per duo, held in memory.
 *
 *   locked ──(first correct key)──▶ one_ready ──(second correct key)──▶ open
 *     ▲                                │                                 │
 *     └────(90s elapsed / cancel)─────┴────(10 min elapsed / seal)──────┘
 *
 * While locked or one_ready, no partner sale data leaves the server at all.
 */
export class RevealManager {
  constructor(db, hub, options = {}) {
    this.db = db;
    this.hub = hub;
    this.armWindowMs = options.armWindowMs ?? ARM_WINDOW_MS;
    this.openWindowMs = options.openWindowMs ?? OPEN_WINDOW_MS;
    /** @type {Map<string, {status: string, readyUserId?: string, deadline?: number, openedAt?: number, expiresAt?: number, snapshot?: object, timer?: NodeJS.Timeout}>} */
    this.rooms = new Map();
  }

  room(duoId) {
    return this.rooms.get(duoId);
  }

  publicState(duoId, viewerId, notice = undefined) {
    const room = this.rooms.get(duoId);
    const onlineUserIds = [...this.hub.onlineUserIds(duoId)];
    const base = {
      status: "locked",
      onlineUserIds,
      serverNow: Date.now(),
    };
    if (!room || room.status === "locked") {
      return notice ? { ...base, notice } : base;
    }
    if (room.status === "one_ready") {
      return {
        ...base,
        status: "one_ready",
        readyBy: room.readyUserId === viewerId ? "me" : "partner",
        deadline: room.deadline,
        ...(notice ? { notice } : {}),
      };
    }
    return {
      ...base,
      status: "open",
      openedAt: room.openedAt,
      expiresAt: room.expiresAt,
      ...(notice ? { notice } : {}),
    };
  }

  /** Send each online member their perspective of the room state. */
  emitState(duoId, notice = undefined) {
    for (const userId of this.hub.onlineUserIds(duoId)) {
      this.hub.sendToUser(duoId, userId, "state", this.publicState(duoId, userId, notice));
    }
  }

  setRoom(duoId, room) {
    if (room.timer) clearTimeout(room.timer);
    this.rooms.set(duoId, room);
  }

  clearTimer(duoId) {
    const room = this.rooms.get(duoId);
    if (room?.timer) clearTimeout(room.timer);
  }

  /**
   * Attempt to turn this member's key.
   * Returns { ok: true, state, snapshot? } or { ok: false, reason: 'invalid' }.
   * Throws with `.code` for business-rule failures.
   */
  arm(user, pin, tzOffset, now = Date.now()) {
    const members = this.db
      .prepare("SELECT id, reveal_pin_hash FROM users WHERE duo_id = ? ORDER BY created_at, id")
      .all(user.duo_id);
    if (members.length < 2) {
      const error = new Error("Your partner hasn't joined yet. Share your invite code first.");
      error.code = "PARTNER_MISSING";
      throw error;
    }

    const me = members.find((m) => m.id === user.id);
    if (!me || !verifySecret(pin, me.reveal_pin_hash)) {
      return { ok: false, reason: "invalid" };
    }

    const duoId = user.duo_id;
    const room = this.rooms.get(duoId);

    if (room?.status === "open") {
      return { ok: true, state: this.publicState(duoId, user.id), snapshot: room.snapshot };
    }

    if (room?.status === "one_ready") {
      if (room.readyUserId === user.id) {
        // Idempotent re-arm (e.g. after a refresh): keep the original window.
        return { ok: true, state: this.publicState(duoId, user.id) };
      }
      // Second key before the deadline: open the vaults for both members.
      this.clearTimer(duoId);
      const openedAt = now;
      const expiresAt = now + this.openWindowMs;
      const snapshot = this.buildSnapshot(duoId, tzOffset, openedAt, expiresAt);
      const next = { status: "open", openedAt, expiresAt, snapshot };
      next.timer = setTimeout(() => this.lock(duoId, "expired"), this.openWindowMs);
      next.timer.unref?.();
      this.rooms.set(duoId, next);
      this.emitState(duoId);
      return { ok: true, state: this.publicState(duoId, user.id), snapshot };
    }

    // First correct key: start the 90 second window.
    const deadline = now + this.armWindowMs;
    const next = { status: "one_ready", readyUserId: user.id, deadline };
    next.timer = setTimeout(() => this.lock(duoId, "window_expired"), this.armWindowMs);
    next.timer.unref?.();
    this.rooms.set(duoId, next);
    this.emitState(duoId);
    return { ok: true, state: this.publicState(duoId, user.id) };
  }

  cancel(user) {
    const duoId = user.duo_id;
    const room = this.rooms.get(duoId);
    if (room?.status === "one_ready" && room.readyUserId === user.id) {
      this.lock(duoId, "cancelled");
    }
    return this.publicState(duoId, user.id);
  }

  close(user) {
    const duoId = user.duo_id;
    const room = this.rooms.get(duoId);
    if (room?.status === "open") {
      this.lock(duoId, "sealed");
    }
    return this.publicState(duoId, user.id);
  }

  lock(duoId, notice) {
    const room = this.rooms.get(duoId);
    if (room?.timer) clearTimeout(room.timer);
    this.rooms.delete(duoId);
    this.emitState(duoId, notice);
  }

  current(duoId) {
    const room = this.rooms.get(duoId);
    return room?.status === "open" ? room.snapshot : null;
  }

  /** Called when a member changes their reveal PIN. */
  onPinChanged(duoId, userId) {
    const room = this.rooms.get(duoId);
    if (!room) return;
    if (room.status === "open") {
      this.lock(duoId, "sealed");
    } else if (room.status === "one_ready" && room.readyUserId === userId) {
      this.lock(duoId, "cancelled");
    }
  }

  buildSnapshot(duoId, tzOffset, openedAt, expiresAt) {
    const members = this.db
      .prepare("SELECT id, name, created_at FROM users WHERE duo_id = ? ORDER BY created_at, id")
      .all(duoId);
    const salesStmt = this.db.prepare(
      "SELECT * FROM sales WHERE user_id = ? ORDER BY occurred_at DESC, created_at DESC",
    );

    const payload = members.map((member) => {
      const rows = salesStmt.all(member.id);
      const totals = summarizeSales(rows, tzOffset, openedAt);
      return {
        id: member.id,
        name: member.name,
        totals: {
          todayCents: totals.todayCents,
          weekCents: totals.weekCents,
          monthCents: totals.monthCents,
          allTimeCents: totals.allTimeCents,
          dealsMonth: totals.dealsMonth,
          avgSaleCents: totals.avgSaleCents,
          bestDayCents: totals.bestDayCents,
          bestDayKey: totals.bestDayKey,
          streak: totals.streak,
        },
        daily: totals.daily,
        recent: rows.slice(0, RECENT_LIMIT).map(serializeSale),
      };
    });

    return { openedAt, expiresAt, serverNow: openedAt, tzOffset, members: payload };
  }

  shutdown() {
    for (const room of this.rooms.values()) {
      if (room.timer) clearTimeout(room.timer);
    }
    this.rooms.clear();
  }
}
