import { normalizeTzOffset } from "./scoring.js";

export const ArmLimit = { max: 8, windowMs: 60_000 };
export const NudgeLimit = { max: 1, windowMs: 5_000 };

export function fail(res, status, code, message) {
  return res.status(status).json({ error: { code, message } });
}

/** Client timezone offset in minutes (JS convention), from header or query. */
export function getTzOffset(req) {
  return normalizeTzOffset(req.get("x-tz-offset") ?? req.query.tzOffset ?? 0);
}

/** In-memory fixed-window limiter. Plenty for a two-person app. */
export class RateLimiter {
  constructor() {
    this.entries = new Map();
    this.sweeper = setInterval(() => {
      const now = Date.now();
      for (const [key, entry] of this.entries) {
        if (entry.resetAt <= now) this.entries.delete(key);
      }
    }, 60_000);
    this.sweeper.unref?.();
  }

  /** Check whether another hit is allowed, without recording one. */
  peek(key) {
    const now = Date.now();
    const entry = this.entries.get(key);
    if (!entry || entry.resetAt <= now) return { allowed: true, remaining: Infinity, retryAfterSeconds: 0 };
    const allowed = entry.count < entry.max;
    return {
      allowed,
      remaining: Math.max(0, entry.max - entry.count),
      retryAfterSeconds: allowed ? 0 : Math.ceil((entry.resetAt - now) / 1000),
    };
  }

  /** Record a hit if allowed. */
  consume(key, max, windowMs) {
    const now = Date.now();
    let entry = this.entries.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs, max };
      this.entries.set(key, entry);
    }
    if (entry.count >= max) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.ceil((entry.resetAt - now) / 1000),
      };
    }
    entry.count += 1;
    entry.max = max;
    return { allowed: true, remaining: max - entry.count, retryAfterSeconds: 0 };
  }

  reset(key) {
    this.entries.delete(key);
  }

  stop() {
    clearInterval(this.sweeper);
  }
}
