import express from "express";
import cookieParser from "cookie-parser";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { openDatabase } from "./db.js";
import {
  SESSION_COOKIE,
  createSession,
  destroySession,
  generateInviteCode,
  getUserBySession,
  hashSecret,
  newId,
  sessionCookieOptions,
  verifySecret,
} from "./auth.js";
import { RealtimeHub, writeEvent } from "./realtime.js";
import { ArmLimit, NudgeLimit, RateLimiter, fail, getTzOffset } from "./http.js";
import { CATEGORIES, serializeSale, summarizeSales } from "./scoring.js";
import { RevealManager } from "./reveal.js";
import { DEMO, ensureDemoData } from "./seed.js";

const DAY = 86_400_000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PIN_RE = /^\d{6}$/;

const registerSchema = z
  .object({
    mode: z.enum(["create", "join"]),
    name: z.string().trim().min(2, "Your name needs at least 2 characters.").max(32, "Keep your name under 32 characters."),
    email: z.string().trim().toLowerCase().regex(EMAIL_RE, "Enter a valid email address.").max(120),
    password: z.string().min(8, "Password must be at least 8 characters.").max(128, "Password is too long."),
    pin: z.string().regex(PIN_RE, "Your reveal key must be exactly 6 digits."),
    duoName: z.string().trim().max(32, "Keep the duo name under 32 characters.").optional(),
    inviteCode: z.string().trim().toUpperCase().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.mode === "create" && (!value.duoName || value.duoName.length < 2)) {
      ctx.addIssue({ code: "custom", path: ["duoName"], message: "Give your duo a name (2+ characters)." });
    }
    if (value.mode === "join" && (!value.inviteCode || value.inviteCode.length !== 6)) {
      ctx.addIssue({ code: "custom", path: ["inviteCode"], message: "Invite codes are 6 characters." });
    }
  });

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(1, "Enter your email.").max(120),
  password: z.string().min(1, "Enter your password.").max(128),
});

const saleSchema = z.object({
  amountCents: z.number().int("Enter a valid amount.").min(1, "Amount must be greater than zero.").max(99_999_999_999, "That amount is too large."),
  note: z.string().trim().max(80, "Keep the note under 80 characters.").optional().default(""),
  category: z.enum(CATEGORIES).optional().default("client"),
  occurredAt: z.number().int().optional(),
});

const nameSchema = z.object({
  name: z.string().trim().min(2, "Your name needs at least 2 characters.").max(32, "Keep your name under 32 characters."),
});

const pinChangeSchema = z.object({
  password: z.string().min(1, "Enter your login password.").max(128),
  newPin: z.string().regex(PIN_RE, "Your new reveal key must be exactly 6 digits."),
});

export function createApp(options = {}) {
  const db = openDatabase(options.dbPath ?? ":memory:");
  const hub = new RealtimeHub();
  const reveal = new RevealManager(db, hub, {
    armWindowMs: options.armWindowMs,
    openWindowMs: options.openWindowMs,
  });
  const limiter = new RateLimiter();
  const demoEnabled = options.demo ?? process.env.DEMO_MODE !== "false";
  const staticDir = options.staticDir ?? null;

  if (demoEnabled) ensureDemoData(db);

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    next();
  });

  // Mutating API calls must be JSON. Combined with SameSite cookies this
  // blocks simple cross-site form posts.
  app.use("/api", (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
      const length = req.headers["content-length"];
      const hasBody = (length && length !== "0") || req.headers["transfer-encoding"];
      if (hasBody && !req.is("application/json")) {
        return fail(res, 415, "UNSUPPORTED_MEDIA_TYPE", "Send requests as JSON.");
      }
    }
    next();
  });

  app.use(express.json({ limit: "32kb" }));
  app.use(cookieParser());

  // ---------- helpers ----------
  const duoMembers = (duoId) =>
    db
      .prepare("SELECT id, name, email, created_at FROM users WHERE duo_id = ? ORDER BY created_at, id")
      .all(duoId);

  function profileFor(user) {
    const duo = db.prepare("SELECT id, name, invite_code, is_demo, created_at FROM duos WHERE id = ?").get(user.duo_id);
    const members = duoMembers(user.duo_id).map((m) => ({
      id: m.id,
      name: m.name,
      isMe: m.id === user.id,
      online: hub.isOnline(user.duo_id, m.id),
    }));
    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        createdAt: user.created_at,
      },
      duo: {
        id: duo.id,
        name: duo.name,
        inviteCode: duo.invite_code,
        isDemo: Boolean(duo.is_demo),
        complete: members.length >= 2,
        members,
      },
    };
  }

  function startSession(req, res, userId) {
    const token = createSession(db, userId);
    res.cookie(SESSION_COOKIE, token, sessionCookieOptions(req));
  }

  function requireAuth(req, res, next) {
    const token = req.cookies?.[SESSION_COOKIE];
    const user = getUserBySession(db, token);
    if (!user) return fail(res, 401, "UNAUTHENTICATED", "Please sign in to continue.");
    req.user = user;
    req.sessionToken = token;
    next();
  }

  function partnerOf(user) {
    return db
      .prepare("SELECT id, name FROM users WHERE duo_id = ? AND id != ? ORDER BY created_at, id LIMIT 1")
      .get(user.duo_id, user.id);
  }

  const routes = express.Router();

  // ---------- health ----------
  routes.get("/health", (_req, res) => {
    res.json({ ok: true, service: "tandem", time: Date.now(), demoEnabled });
  });

  // ---------- auth ----------
  routes.post("/auth/register", (req, res) => {
    const gate = limiter.consume(`register:${req.ip}`, 40, 60 * 60_000);
    if (!gate.allowed) return fail(res, 429, "TOO_MANY_ATTEMPTS", "Too many sign-up attempts. Try again in a little while.");

    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Check your details.");
    const { mode, name, email, password, pin, duoName, inviteCode } = parsed.data;

    const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
    if (existing) return fail(res, 409, "EMAIL_TAKEN", "That email already has an account. Try signing in.");

    const now = Date.now();
    const passwordHash = hashSecret(password);
    const pinHash = hashSecret(pin);
    const userId = newId();
    let duoId;
    let joinedDuoId = null;

    db.exec("BEGIN IMMEDIATE");
    try {
      if (mode === "create") {
        duoId = newId();
        const code = generateInviteCode(db);
        db.prepare("INSERT INTO duos (id, name, invite_code, is_demo, created_at) VALUES (?, ?, ?, 0, ?)").run(
          duoId,
          duoName,
          code,
          now,
        );
        db.prepare(
          `INSERT INTO users (id, duo_id, name, email, password_hash, reveal_pin_hash, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ).run(userId, duoId, name, email, passwordHash, pinHash, now);
      } else {
        const duo = db.prepare("SELECT * FROM duos WHERE invite_code = ?").get(inviteCode);
        if (!duo) {
          db.exec("ROLLBACK");
          return fail(res, 404, "INVALID_CODE", "We couldn't find a duo with that invite code.");
        }
        const count = db.prepare("SELECT COUNT(*) AS n FROM users WHERE duo_id = ?").get(duo.id).n;
        if (count >= 2) {
          db.exec("ROLLBACK");
          return fail(res, 409, "DUO_FULL", "That duo already has two members.");
        }
        duoId = duo.id;
        joinedDuoId = duo.id;
        db.prepare(
          `INSERT INTO users (id, duo_id, name, email, password_hash, reveal_pin_hash, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ).run(userId, duoId, name, email, passwordHash, pinHash, now);
      }
      db.exec("COMMIT");
    } catch (error) {
      try {
        db.exec("ROLLBACK");
      } catch {
        /* already rolled back */
      }
      throw error;
    }

    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(userId);
    startSession(req, res, userId);
    if (joinedDuoId) hub.broadcast(joinedDuoId, "directory", { changed: true });
    res.status(201).json({ profile: profileFor(user), revealState: reveal.publicState(duoId, userId) });
  });

  routes.post("/auth/login", (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Check your details.");
    const { email, password } = parsed.data;
    const gate = limiter.peek(`login:${req.ip}:${email}`);
    if (!gate.allowed) {
      res.setHeader("Retry-After", String(gate.retryAfterSeconds));
      return fail(res, 429, "TOO_MANY_ATTEMPTS", "Too many attempts. Please wait a few minutes and try again.");
    }
    const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
    const valid = user ? verifySecret(password, user.password_hash) : verifySecret(password, DUMMY_HASH);
    if (!user || !valid) {
      limiter.consume(`login:${req.ip}:${email}`, 10, 15 * 60_000);
      return fail(res, 401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
    }
    limiter.reset(`login:${req.ip}:${email}`);
    startSession(req, res, user.id);
    res.json({ profile: profileFor(user), revealState: reveal.publicState(user.duo_id, user.id) });
  });

  routes.post("/auth/demo", (req, res) => {
    if (!demoEnabled) return fail(res, 404, "NOT_FOUND", "Demo mode is off.");
    const role = req.body?.role === "sam" ? "sam" : req.body?.role === "alex" ? "alex" : null;
    if (!role) return fail(res, 400, "VALIDATION_ERROR", "Choose a demo member.");
    const member = DEMO.members[role];
    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(member.id);
    if (!user) return fail(res, 503, "DEMO_UNAVAILABLE", "Demo data is not ready.");
    startSession(req, res, user.id);
    res.json({ profile: profileFor(user), revealState: reveal.publicState(user.duo_id, user.id) });
  });

  routes.post("/auth/logout", requireAuth, (req, res) => {
    destroySession(db, req.sessionToken);
    res.clearCookie(SESSION_COOKIE, { path: "/" });
    res.status(204).end();
  });

  // ---------- profile ----------
  routes.get("/auth/me", requireAuth, (req, res) => {
    res.json({
      profile: profileFor(req.user),
      revealState: reveal.publicState(req.user.duo_id, req.user.id),
    });
  });

  routes.patch("/me", requireAuth, (req, res) => {
    const parsed = nameSchema.safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Check your name.");
    db.prepare("UPDATE users SET name = ? WHERE id = ?").run(parsed.data.name, req.user.id);
    req.user.name = parsed.data.name;
    hub.broadcast(req.user.duo_id, "directory", { changed: true });
    res.json({ profile: profileFor(req.user) });
  });

  routes.post("/me/reveal-pin", requireAuth, (req, res) => {
    const parsed = pinChangeSchema.safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Check your new key.");
    const row = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(req.user.id);
    if (!verifySecret(parsed.data.password, row.password_hash)) {
      return fail(res, 401, "INVALID_PASSWORD", "Your login password is incorrect.");
    }
    db.prepare("UPDATE users SET reveal_pin_hash = ? WHERE id = ?").run(hashSecret(parsed.data.newPin), req.user.id);
    reveal.onPinChanged(req.user.duo_id, req.user.id);
    res.json({ ok: true, revealState: reveal.publicState(req.user.duo_id, req.user.id) });
  });

  // ---------- sales (owner-only, always) ----------
  routes.get("/sales", requireAuth, (req, res) => {
    const tzOffset = getTzOffset(req);
    const rows = db
      .prepare("SELECT * FROM sales WHERE user_id = ? ORDER BY occurred_at DESC, created_at DESC")
      .all(req.user.id);
    res.json({
      sales: rows.map(serializeSale),
      summary: summarizeSales(rows, tzOffset),
      tzOffset,
    });
  });

  routes.post("/sales", requireAuth, (req, res) => {
    const parsed = saleSchema.safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Check the sale details.");
    const now = Date.now();
    const occurredAt = parsed.data.occurredAt ?? now;
    if (occurredAt > now + 5 * 60_000) {
      return fail(res, 400, "FUTURE_DATE", "A sale can't be dated in the future.");
    }
    if (occurredAt < now - 5 * 365 * DAY) {
      return fail(res, 400, "TOO_OLD", "That date is too far in the past.");
    }
    const id = newId();
    db.prepare(
      `INSERT INTO sales (id, user_id, duo_id, amount_cents, note, category, occurred_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, req.user.id, req.user.duo_id, parsed.data.amountCents, parsed.data.note, parsed.data.category, occurredAt, now);
    const row = db.prepare("SELECT * FROM sales WHERE id = ?").get(id);
    res.status(201).json({ sale: serializeSale(row) });
  });

  routes.delete("/sales/:id", requireAuth, (req, res) => {
    const result = db.prepare("DELETE FROM sales WHERE id = ? AND user_id = ?").run(req.params.id, req.user.id);
    if (result.changes === 0) return fail(res, 404, "NOT_FOUND", "That sale no longer exists.");
    res.status(204).end();
  });

  // ---------- reveal ----------
  routes.get("/reveal/state", requireAuth, (req, res) => {
    res.json({ state: reveal.publicState(req.user.duo_id, req.user.id) });
  });

  routes.post("/reveal/arm", requireAuth, (req, res) => {
    const pin = typeof req.body?.pin === "string" ? req.body.pin.trim() : "";
    if (!PIN_RE.test(pin)) return fail(res, 400, "INVALID_KEY", "Your reveal key is 6 digits.");

    const gate = limiter.consume(`arm:${req.user.id}`, ArmLimit.max, ArmLimit.windowMs);
    if (!gate.allowed) {
      res.setHeader("Retry-After", String(gate.retryAfterSeconds));
      return fail(res, 429, "TOO_MANY_ATTEMPTS", "Too many key attempts. Wait a minute, then try again.");
    }

    let result;
    try {
      result = reveal.arm(req.user, pin, getTzOffset(req));
    } catch (error) {
      if (error.code === "PARTNER_MISSING") {
        return fail(res, 409, "PARTNER_MISSING", error.message);
      }
      throw error;
    }
    if (!result.ok) {
      return fail(res, 400, "INVALID_KEY", "That key didn't turn. Check your 6 digits and try again.");
    }
    res.json({ state: result.state, snapshot: result.snapshot ?? null });
  });

  routes.post("/reveal/cancel", requireAuth, (req, res) => {
    res.json({ state: reveal.cancel(req.user) });
  });

  routes.post("/reveal/close", requireAuth, (req, res) => {
    res.json({ state: reveal.close(req.user) });
  });

  routes.get("/reveal/current", requireAuth, (req, res) => {
    const snapshot = reveal.current(req.user.duo_id);
    if (!snapshot) return fail(res, 409, "REVEAL_LOCKED", "Both keys are needed before the vaults open.");
    res.json({ snapshot });
  });

  // ---------- nudges ----------
  routes.post("/nudge", requireAuth, (req, res) => {
    const partner = partnerOf(req.user);
    if (!partner) return fail(res, 409, "PARTNER_MISSING", "Invite your partner before sending a nudge.");
    if (!hub.isOnline(req.user.duo_id, partner.id)) {
      return fail(res, 409, "PARTNER_OFFLINE", `${partner.name.split(" ")[0]} is offline right now.`);
    }
    const key = `nudge:${req.user.id}`;
    const gate = limiter.consume(key, 1, NudgeLimit.windowMs);
    if (!gate.allowed) {
      res.setHeader("Retry-After", String(gate.retryAfterSeconds));
      return fail(res, 429, "SLOW_DOWN", `Give ${partner.name.split(" ")[0]} a second to see the last nudge.`);
    }
    hub.sendToUser(req.user.duo_id, partner.id, "nudge", {
      from: { id: req.user.id, name: req.user.name },
      at: Date.now(),
    });
    res.json({ ok: true });
  });

  // ---------- realtime stream ----------
  routes.get("/events", requireAuth, (req, res) => {
    res.status(200);
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();
    req.socket.setTimeout(0);
    req.socket.setNoDelay(true);

    hub.add(req.user.duo_id, req.user.id, res);
    writeEvent(res, "state", reveal.publicState(req.user.duo_id, req.user.id));
    reveal.emitState(req.user.duo_id);

    let closed = false;
    const cleanup = () => {
      if (closed) return;
      closed = true;
      hub.remove(req.user.duo_id, req.user.id, res);
      reveal.emitState(req.user.duo_id);
    };
    req.on("close", cleanup);
    req.on("error", cleanup);
  });

  app.use("/api", routes);
  app.use("/api", (_req, res) => fail(res, 404, "NOT_FOUND", "That endpoint does not exist."));

  // ---------- built frontend (production) ----------
  if (staticDir && existsSync(join(staticDir, "index.html"))) {
    const csp = [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self'",
      "connect-src 'self'",
      "manifest-src 'self'",
      "worker-src 'self'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; ");

    app.use((req, res, next) => {
      if (!req.path.startsWith("/api")) res.setHeader("Content-Security-Policy", csp);
      next();
    });
    app.use(
      express.static(staticDir, {
        index: false,
        setHeaders(res, filePath) {
          if (filePath.includes(`${join(staticDir, "assets")}`)) {
            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          } else {
            res.setHeader("Cache-Control", "no-cache");
          }
        },
      }),
    );
    app.use((req, res, next) => {
      if (req.method !== "GET" || req.path.startsWith("/api")) return next();
      res.setHeader("Cache-Control", "no-cache");
      res.sendFile(join(staticDir, "index.html"));
    });
  }

  // ---------- errors ----------
  app.use((err, _req, res, _next) => {
    if (err?.type === "entity.too.large") return fail(res, 413, "TOO_LARGE", "That request is too large.");
    if (err?.type === "entity.parse.failed" || err instanceof SyntaxError) {
      return fail(res, 400, "INVALID_JSON", "That request couldn't be read.");
    }
    console.error("[tandem] unexpected error:", err);
    fail(res, 500, "SERVER_ERROR", "Something went wrong on our side. Please try again.");
  });

  return {
    app,
    db,
    hub,
    reveal,
    close() {
      reveal.shutdown();
      hub.close();
      limiter.stop();
      try {
        db.close();
      } catch {
        /* already closed */
      }
    },
  };
}

const DUMMY_HASH = hashSecret("tandem-dummy-password");
