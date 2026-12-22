# Tandem — Keep your wins close. Reveal them together.

Tandem is a private sales ledger for exactly two people. Each of you logs deals and receipts in a
vault only you can open. Neither of you can see the other's entries, totals, or even hints about them
— until you both turn your own 6-digit reveal key inside the same 90-second window. Then both
scorecards open side by side for 10 minutes and seal themselves again.

It is a high-end mobile-first PWA (installable on iOS and Android, responsive up to desktop) with a
small zero-dependency-database Node backend and realtime sync over Server-Sent Events.

| Reveal room | Open scorecard | Log a sale |
| --- | --- | --- |
| ![Reveal room](docs/screenshots/reveal-room.png) | ![Scorecard](docs/screenshots/scorecard.png) | ![Log a sale](docs/screenshots/log-sale.png) |

More screens in [`docs/screenshots/`](docs/screenshots).

---

## Quick start

Requirements: **Node.js 22.13 or newer** (the server uses the built-in `node:sqlite` module).

```bash
npm install
npm run build      # type-check + build the PWA into dist/
npm start          # serves the app and API on http://localhost:3001
```

Open http://localhost:3001. A demo duo ("Studio Showdown") is seeded automatically, so you can try the
whole thing immediately.

### Try the dual-key reveal in 60 seconds

1. Open http://localhost:3001 and click **Enter as Alex**.
2. Open it again in a second tab or a private window and click **Enter as Sam**.
3. On each screen open **Reveal** and enter that person's key:
   - Alex: `246810`
   - Sam: `135790`
4. The first key starts a 90-second countdown; the second key opens both scorecards at once for
   10 minutes. Close the vaults early with **Seal now** / **Seal both vaults**, or watch them seal
   themselves (or just let the 90-second window run out to see the first key expire).

Demo logins bypass the login form for convenience — the real sign-up, sign-in, invite and key flows are
all live too. Demo sales refresh every day so the showcase always has today's numbers.

### Development

```bash
npm run dev        # API on :3001 (watch mode) + Vite dev server on :5173 with /api proxy
npm test           # 19 API + timer tests (node:test), about half a minute
npm run icons      # regenerate PWA icons from scripts/generate-icons.js
```

For development open http://localhost:5173 (Vite proxies `/api` to port 3001).

---

## How it works

### Pairing a real duo

1. **Create a duo** — name, email, password and your own 6-digit reveal key. You immediately get a
   6-character invite code and link (`/?invite=CODE`).
2. **Share the invite** — copy the code, copy the link, or use the native share sheet on a phone.
3. **They join** — the second person opens the link (code pre-filled) or enters the code on the
   landing page, picks their own password and their own reveal key. The duo is full after two people;
   a third person cannot join.

Without a partner, the app still works as a private ledger — the vault quietly shows a "half-built
duo" card with the invite shortcut instead of a partner card.

### Logging sales

- Amount (decimal input, parsed as integer cents without floating-point math), optional note
  (receipt-style, up to 80 characters), category (client deal, receipt, retainer, commission, other)
  and the date it landed (back-dated entries allowed, future dates rejected).
- Totals update immediately: this month, today, this week (Monday → today), current streak, average
  sale, and a 7-day chart.
- Any sale can be removed with a two-tap confirmation.
- Everything is USD and stored as integer cents.

### Dual-key reveal state machine

| State | What happens |
| --- | --- |
| `locked` | Default. Each vault is private. Public state only shares who is online. |
| `one_ready` | One key was accepted. A 90-second deadline starts (`deadline`). The other person sees "X's key is turned" everywhere in realtime. The first person can withdraw, nudge, or wait. |
| `open` | The second key was accepted in time. Both scorecards open instantly on both devices, confetti fires, and the window lasts 10 minutes from the second key (`expiresAt`). Either person can seal early. |
| back to `locked` | On timeout, seal, or cancel. The shared snapshot is dropped from memory and both clients see a notice. |

- A wrong key returns `INVALID_KEY` without saying how close it was; 8 attempts per minute are allowed.
- Keys must be 6 digits, are stored only as a scrypt hash, and never leave the server.
- The reveal window is fixed: 90 seconds to match keys, 10 minutes open. Both are enforced by server
  timers, so closing the tab does not keep a vault open.
- If the 90-second window expires before the second key arrives, the first key is dropped and must be
  re-entered.

### Privacy and security model

- **Owner-only sales.** Every query for sales filters by the authenticated user's id. The partner's
  amounts, notes, categories and totals are never sent to the other person's browser while locked.
  There are no "hint" endpoints (no "they logged a sale today" pings, no masked totals computed on the
  server). The masked `$••••` on the partner card is static decoration.
- **Snapshot only while open.** When both keys match, the server builds the two scorecards in memory
  for the open window only. It is never written to the database. `GET /api/reveal/current` returns
  `409 REVEAL_LOCKED` once the window closes.
- **Auth.** Passwords and reveal keys are hashed with Node's `crypto.scrypt` and a per-user salt.
  Sessions are random 256-bit tokens stored hashed in SQLite and sent as an `httpOnly`, `SameSite=Lax`
  cookie (`Path=/`; `Secure` automatically on HTTPS or when `COOKIE_SECURE=true`). Logout destroys the
  server-side session and clears the cookie.
- **Request hardening.** State-changing API calls must be `application/json` (blocks cross-site form
  posts), all input is validated with Zod, responses set `X-Content-Type-Options`, `X-Frame-Options`,
  `Referrer-Policy` and `Permissions-Policy`. Production HTML gets a strict Content-Security-Policy
  (`default-src 'self'`, no inline/eval scripts, same-origin fonts and connections).
- **Rate limiting.** In-memory sliding windows on sign-up, login, reveal-key attempts and nudges.
- **Realtime is metadata only.** The SSE stream (`/api/events`) carries reveal status, presence,
  deadlines and nudge pings. It never carries sale amounts or notes. A nudge is rate-limited to one
  per 5 seconds per person.
- **Time zones.** The browser sends its `X-TZ-Offset` header; today/week/month boundaries and the 7-day
  chart are computed in the person's own local time.
- **Not included:** end-to-end encryption (the server can compute totals and opens the vault, so it
  sees the data at rest), email verification, password reset by email, and multi-instance
  horizontal scaling (reveal timers and SSE connections live in one process).

### PWA and installation

- Web app manifest (standalone display, portrait-friendly, theme color, maskable icon), generated
  PNG icons (192/512/maskable/apple-touch), SVG favicon, and an iOS/Android-friendly meta set.
- A service worker pre-caches the app shell, serves navigations network-first (so new deploys land
  immediately) and hashed assets cache-first. It **never** caches `/api` responses, and the reveal
  flow always requires a live connection. Offline, the shell still opens and shows a friendly
  "Can't reach your vault" screen with a retry button.
- **Installing:** on Android Chrome use "Add to Home screen" / "Install app"; on iOS Safari use Share →
  "Add to Home Screen". Service workers and install prompts require a **secure context**: `localhost`
  works for testing, but real phones need HTTPS (see below).

### Putting it on your phones

Any host that runs Node 22.13+ works. Build, then run the server behind HTTPS:

```bash
npm ci
npm run build
PORT=3001 DATA_DIR=/var/lib/tandem COOKIE_SECURE=true npm start
```

- Put it behind Caddy, nginx, or a PaaS router that terminates TLS and forwards to port 3001. The app
  trusts one proxy hop, so `Secure` cookies and SSE work behind TLS termination.
- For a quick private test on your LAN without TLS, set `COOKIE_SECURE=false` and use
  `http://<your-computer-ip>:3001` on the same Wi-Fi. Installing as a PWA will not be offered over
  plain HTTP, but the app itself works.
- Data is one SQLite file (`DB_PATH`, default `<DATA_DIR>/tandem.sqlite`). Back it up by copying it.
  `DATA_DIR` keeps the database and its `-wal`/`-shm` files together.

#### Android APK (Capacitor)

The project includes a themed Android project via Capacitor (custom Tandem icons, dark `#080B0A` splash screens, and dark status/navigation bars):

```bash
npm run android:assets      # regenerate Android icons & splash screens
npm run build
# Set your deployed HTTPS backend URL before syncing:
#   macOS/Linux: TANDEM_SERVER_URL=https://your-host.example.com npx cap sync android
#   PowerShell:  $env:TANDEM_SERVER_URL="https://your-host.example.com"; npx cap sync android
npm run cap:build:debug     # installs directly on Android phones (signed debug APK)
npm run cap:android         # or open android/ in Android Studio for signed Play Store builds
```

`capacitor.config.ts` reads `TANDEM_SERVER_URL` from the environment:

- **With `TANDEM_SERVER_URL` set** — the APK loads the web app straight from your deployed HTTPS origin (same-origin `/api` calls, `httpOnly` cookies, and `GET /api/events` SSE work out of the box, and web deploys update the app automatically without rebuilding the APK).
- **Without `TANDEM_SERVER_URL`** — the APK bundles `dist/` locally and shows a "Connect your server" screen until you rebuild with your HTTPS URL.

There is no Neon or Cloudflare requirement by default — the backend is a single self-hosted Node 22.13+ server storing data in a local SQLite file (`node:sqlite`).

#### Docker

```bash
docker build -t tandem .
docker run -d --name tandem -p 3001:3001 -v tandem-data:/data -e COOKIE_SECURE=false tandem
```

Mount `/data` to persist the database. Set `COOKIE_SECURE=true` (or leave it unset) when TLS is
terminated in front of the container.

### Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3001` | Port the Node server listens on. |
| `DATA_DIR` | `./data` | Directory for the SQLite database. |
| `DB_PATH` | `<DATA_DIR>/tandem.sqlite` | Full path to the SQLite file (overrides `DATA_DIR`). |
| `DEMO_MODE` | `true` (enabled unless `"false"`) | Seeds/refreshes the "Studio Showdown" demo duo and shows the demo buttons. Set to `false` for a private deployment. |
| `COOKIE_SECURE` | auto | `true` always sets `Secure` cookies; `false` disables them (plain-HTTP LAN testing). Unset: `Secure` whenever the request arrived over HTTPS. |

There is no separate build-time API URL: the frontend calls same-origin `/api`.

---

## Project map

```
server/
  index.js       entry point: env, static dist, graceful shutdown
  app.js         Express app: auth, sales, reveal, nudge, SSE, CSP, static serving
  auth.js        scrypt hashing, session cookies, invite codes
  db.js          node:sqlite schema + helpers (WAL, foreign keys)
  reveal.js      dual-key reveal state machine + server timers
  realtime.js    SSE hub (presence, state fan-out, nudges)
  scoring.js     integer-cents summaries, streaks, 7-day series
  seed.js        demo duo and daily refresh
  http.js        rate limiter, JSON helpers, timezone header parsing
src/
  App.tsx        session boot, SSE wiring, reveal/sales orchestration, sheets
  screens/       AuthScreen, HomeScreen (vault), RevealScreen, RevealResult, SettingsScreen
  components/    PinPad/PinField, Sheet, Charts, Confetti, CountUp, Toasts, nav, sale sheets…
  styles/        base, auth, home, reveal, settings, sheets (CSS design system)
  lib/           api client, formatting + money parsing, clipboard, ticking clock
public/          manifest, service worker, favicon, generated icons
scripts/         generate-icons.js (renders the PWA icons from SVG)
tests/           API, privacy, reveal and accelerated-timer tests
capacitor.config.ts  Capacitor config; `server.url` must be the deployed HTTPS origin
android/           Capacitor Android project (generated; build with Android Studio or gradlew)
```

### Design notes

- Dark, editorial look: warm charcoal surfaces, volt-lime for your side, coral for your partner, with
  serif-italic accents (Instrument Serif), Bricolage Grotesque for display and Manrope for UI text —
  all bundled locally, no external font requests.
- Motion is purposeful: spring bottom-nav pill, staggered card entrances, rolling CountUp totals,
  animated 7-day bars, PIN dots with shake-on-error, a pulsing "key turned" state, a canvas confetti
  burst when the vaults open, bottom sheets with focus trapping. `prefers-reduced-motion` is honored.
- Layout targets 320 px phones through ultrawide: single column and docked bottom nav on phones, a
  centered phone-like column for the vault on desktop, a two-column story + card split on desktop
  landing, and a two-column scorecard when the reveal opens on wide screens.

## Tests

`npm test` runs the server suite against an in-memory database:

- `tests/api.test.js` — registration/pairing rules, auth and cookie invalidation, strict sale privacy
  and ownership, cents math and 7-day series, profile rename, the full dual-key reveal flow, key
  change rules, rate limits, SSE events (and that no sale data ever rides the stream), demo ledgers.
- `tests/timers.test.js` — accelerated reveal windows: 90-second expiry with `window_expired`, open
  window auto-sealing with `expired` and the snapshot disappearing, and the 10-minute timer starting
  at the second key.

The browser flows (pairing, sales, reveal, settings, PWA install/offline shell, responsive layouts)
were verified end-to-end in headless Chrome at 320, 390, 912 and 1440 px widths.
