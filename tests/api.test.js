import test, { after, before, describe } from "node:test";
import assert from "node:assert/strict";
import {
  createClient,
  createFounder,
  joinPartner,
  openEventStream,
  sleep,
  startServer,
  uniqueEmail,
} from "./helpers.js";

let ctx;

before(async () => {
  ctx = await startServer();
});

after(async () => {
  await ctx.stop();
});

describe("auth & pairing", () => {
  test("health endpoint answers", async () => {
    const client = createClient(ctx.baseUrl);
    const res = await client.get("/health");
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
  });

  test("create a duo, invite a partner, and lock the duo at two members", async () => {
    const founder = await createFounder(ctx.baseUrl, { name: "Avery One" });
    assert.equal(founder.response.status, 201);
    const founderProfile = founder.response.body.profile;
    assert.equal(founderProfile.duo.complete, false);
    assert.match(founderProfile.duo.inviteCode, /^[A-Z0-9]{6}$/);
    assert.equal(founderProfile.duo.members.length, 1);
    assert.equal(founderProfile.user.email, founder.email);
    assert.equal(founder.response.body.revealState.status, "locked");
    assert.ok(founder.response.body.revealState.serverNow > 0);
    // The password must never come back from the API.
    assert.equal(JSON.stringify(founder.response.body).includes(founder.password), false);

    const partner = await joinPartner(ctx.baseUrl, founderProfile.duo.inviteCode, { name: "Blake Two" });
    assert.equal(partner.response.status, 201);
    assert.equal(partner.response.body.profile.duo.complete, true);
    assert.equal(partner.response.body.profile.duo.id, founderProfile.duo.id);
    assert.equal(partner.response.body.profile.duo.members.length, 2);

    const me = await founder.client.get("/auth/me");
    assert.equal(me.status, 200);
    assert.equal(me.body.profile.duo.complete, true);
    assert.equal(me.body.profile.duo.members.length, 2);

    // A third person cannot squeeze in.
    const third = await joinPartner(ctx.baseUrl, founderProfile.duo.inviteCode);
    assert.equal(third.response.status, 409);
    assert.equal(third.response.body.error.code, "DUO_FULL");
  });

  test("rejects duplicate emails, bad codes, weak input and non-JSON writes", async () => {
    const founder = await createFounder(ctx.baseUrl);
    assert.equal(founder.response.status, 201);

    const duplicate = await createFounder(ctx.baseUrl, { email: founder.email });
    assert.equal(duplicate.response.status, 409);
    assert.equal(duplicate.response.body.error.code, "EMAIL_TAKEN");

    const badCode = await joinPartner(ctx.baseUrl, "ZZZZZZ");
    assert.equal(badCode.response.status, 404);
    assert.equal(badCode.response.body.error.code, "INVALID_CODE");

    const badPin = await createFounder(ctx.baseUrl, { pin: "12ab" });
    assert.equal(badPin.response.status, 400);
    assert.equal(badPin.response.body.error.code, "VALIDATION_ERROR");

    const shortPassword = await createFounder(ctx.baseUrl, { password: "short" });
    assert.equal(shortPassword.response.status, 400);

    const client = createClient(ctx.baseUrl);
    const plain = await client.post("/auth/login", "email=a@b.c&password=nope", {
      "content-type": "application/x-www-form-urlencoded",
    });
    assert.equal(plain.status, 415);
    assert.equal(plain.body.error.code, "UNSUPPORTED_MEDIA_TYPE");
  });

  test("login, wrong password and logout lifecycle", async () => {
    const founder = await createFounder(ctx.baseUrl);
    assert.equal(founder.response.status, 201);

    const fresh = createClient(ctx.baseUrl);
    const anon = await fresh.get("/auth/me");
    assert.equal(anon.status, 401);
    assert.equal(anon.body.error.code, "UNAUTHENTICATED");

    const wrong = await fresh.post("/auth/login", { email: founder.email, password: "definitely-wrong" });
    assert.equal(wrong.status, 401);
    assert.equal(wrong.body.error.code, "INVALID_CREDENTIALS");

    const right = await fresh.post("/auth/login", { email: founder.email.toUpperCase(), password: founder.password });
    assert.equal(right.status, 200);
    assert.equal(right.body.profile.user.email, founder.email);
    // Session cookie is httpOnly + SameSite=Lax.
    const setCookie = right.headers.getSetCookie().find((value) => value.startsWith("tandem_session="));
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Lax/i);

    const me = await fresh.get("/auth/me");
    assert.equal(me.status, 200);

    const out = await fresh.post("/auth/logout");
    assert.equal(out.status, 204);
    const afterOut = await fresh.get("/auth/me");
    assert.equal(afterOut.status, 401);

    // The old cookie value was invalidated server-side as well.
    const stale = createClient(ctx.baseUrl);
    const forged = await fetch(`${ctx.baseUrl}/auth/me`, { headers: { cookie: `tandem_session=${extractToken(setCookie)}` } });
    assert.equal(forged.status, 401);
    assert.equal(stale.cookie, "");
  });

  test("demo duo can be entered without the demo keys", async () => {
    const alex = createClient(ctx.baseUrl);
    const sam = createClient(ctx.baseUrl);
    const a = await alex.post("/auth/demo", { role: "alex" });
    const s = await sam.post("/auth/demo", { role: "sam" });
    assert.equal(a.status, 200);
    assert.equal(s.status, 200);
    assert.equal(a.body.profile.duo.isDemo, true);
    assert.equal(a.body.profile.duo.complete, true);
    assert.equal(s.body.profile.duo.complete, true);
    assert.equal(a.body.profile.duo.members.length, 2);
    assert.match(a.body.profile.user.name, /Alex/i);
    assert.match(s.body.profile.user.name, /Sam/i);

    const bad = await createClient(ctx.baseUrl).post("/auth/demo", { role: "mallory" });
    assert.equal(bad.status, 400);
  });
});

function extractToken(setCookie) {
  return setCookie.split(";")[0].split("=")[1];
}

describe("sales vault privacy", () => {
  test("each member only ever sees and deletes their own sales", async () => {
    const founder = await createFounder(ctx.baseUrl);
    const partner = await joinPartner(ctx.baseUrl, founder.response.body.profile.duo.inviteCode);
    assert.equal(founder.response.status, 201);
    assert.equal(partner.response.status, 201);

    const alexSale = await founder.client.post("/sales", {
      amountCents: 125_050,
      note: "ALEX-SECRET-NOTE",
      category: "client",
    });
    assert.equal(alexSale.status, 201);
    assert.equal(alexSale.body.sale.amountCents, 125_050);
    assert.equal(alexSale.body.sale.note, "ALEX-SECRET-NOTE");

    const samSale = await partner.client.post("/sales", {
      amountCents: 77_700,
      note: "SAM-SECRET-NOTE",
      category: "retainer",
    });
    assert.equal(samSale.status, 201);

    // Alex's vault contains Alex's sale and zero traces of Sam's.
    const alexVault = await founder.client.get("/sales");
    assert.equal(alexVault.status, 200);
    assert.equal(alexVault.body.sales.length, 1);
    assert.equal(alexVault.body.sales[0].id, alexSale.body.sale.id);
    const serializedAlex = JSON.stringify(alexVault.body);
    assert.equal(serializedAlex.includes("SAM-SECRET-NOTE"), false);
    assert.equal(serializedAlex.includes("77700"), false);
    assert.equal(serializedAlex.includes(partner.response.body.profile.user.id), false);
    assert.equal(alexVault.body.summary.todayCents, 125_050);

    // Sam's vault contains Sam's sale and zero traces of Alex's.
    const samVault = await partner.client.get("/sales");
    assert.equal(samVault.body.sales.length, 1);
    assert.equal(samVault.body.sales[0].id, samSale.body.sale.id);
    const serializedSam = JSON.stringify(samVault.body);
    assert.equal(serializedSam.includes("ALEX-SECRET-NOTE"), false);
    assert.equal(serializedSam.includes("125050"), false);

    // Sam cannot delete Alex's sale, and the attempt reveals nothing.
    const intrusion = await partner.client.delete(`/sales/${alexSale.body.sale.id}`);
    assert.equal(intrusion.status, 404);
    assert.equal(intrusion.body.error.code, "NOT_FOUND");
    const stillThere = await founder.client.get("/sales");
    assert.equal(stillThere.body.sales.length, 1);

    // Alex can delete their own sale.
    const removed = await founder.client.delete(`/sales/${alexSale.body.sale.id}`);
    assert.equal(removed.status, 204);
    const emptyVault = await founder.client.get("/sales");
    assert.equal(emptyVault.body.sales.length, 0);
    assert.equal(emptyVault.body.summary.allTimeCents, 0);

    // Anonymous visitors are shut out entirely.
    const anonymous = createClient(ctx.baseUrl);
    assert.equal((await anonymous.get("/sales")).status, 401);
    assert.equal((await anonymous.post("/sales", { amountCents: 100 })).status, 401);
    assert.equal((await anonymous.delete(`/sales/${samSale.body.sale.id}`)).status, 401);
  });

  test("validates sale input and computes totals with integer cents", async () => {
    const founder = await createFounder(ctx.baseUrl);
    const { client } = founder;

    const invalidCases = [
      [{ amountCents: 0 }, "VALIDATION_ERROR"],
      [{ amountCents: -500 }, "VALIDATION_ERROR"],
      [{ amountCents: 10.5 }, "VALIDATION_ERROR"],
      [{ amountCents: "1000" }, "VALIDATION_ERROR"],
      [{ amountCents: 1000, category: "crypto" }, "VALIDATION_ERROR"],
      [{ amountCents: 1000, note: "x".repeat(81) }, "VALIDATION_ERROR"],
      [{ amountCents: 1000, occurredAt: Date.now() + 60 * 60_000 }, "FUTURE_DATE"],
      [{ amountCents: 1000, occurredAt: Date.now() - 8 * 365 * 86_400_000 }, "TOO_OLD"],
    ];
    for (const [body, code] of invalidCases) {
      const res = await client.post("/sales", body);
      assert.equal(res.status, 400, `expected 400 for ${JSON.stringify(body)}`);
      assert.equal(res.body.error.code, code, `unexpected code for ${JSON.stringify(body)}`);
    }

    // 19.99 + 0.01 + 0.10 must equal exactly 20.10 in cents (no float drift).
    const amounts = [1999, 1, 10];
    for (const amountCents of amounts) {
      const res = await client.post("/sales", { amountCents, note: "Receipt", category: "receipt" });
      assert.equal(res.status, 201);
      assert.equal(res.body.sale.amountCents, amountCents);
      assert.equal(res.body.sale.note, "Receipt");
      assert.equal(res.body.sale.category, "receipt");
    }
    const vault = await client.get("/sales", { "X-TZ-Offset": "0" });
    assert.equal(vault.status, 200);
    assert.equal(vault.body.sales.length, 3);
    assert.equal(vault.body.summary.todayCents, 2010);
    assert.equal(vault.body.summary.weekCents, 2010);
    assert.equal(vault.body.summary.monthCents, 2010);
    assert.equal(vault.body.summary.allTimeCents, 2010);
    assert.equal(vault.body.summary.dealsMonth, 3);
    assert.equal(vault.body.summary.avgSaleCents, 670);
    // 7-day series is chronological and its last bar is today.
    assert.equal(vault.body.summary.daily.length, 7);
    assert.equal(vault.body.summary.daily.at(-1).amountCents, 2010);
    assert.equal(vault.body.summary.daily.at(-1).isToday, true);
    assert.equal(vault.body.summary.daily.reduce((sum, day) => sum + day.amountCents, 0), 2010);
  });

  test("profile rename broadcasts to the partner and validates names", async () => {
    const founder = await createFounder(ctx.baseUrl);
    const partner = await joinPartner(ctx.baseUrl, founder.response.body.profile.duo.inviteCode);

    const bad = await founder.client.patch("/me", { name: "A" });
    assert.equal(bad.status, 400);

    const renamed = await founder.client.patch("/me", { name: "Captain Close" });
    assert.equal(renamed.status, 200);
    assert.equal(renamed.body.profile.user.name, "Captain Close");

    const seenByPartner = await partner.client.get("/auth/me");
    const names = seenByPartner.body.profile.duo.members.map((member) => member.name).sort();
    assert.deepEqual(names, ["Captain Close", "Jordan Partner"]);
  });
});

describe("dual-key reveal", () => {
  test("both keys open both vaults, one key never does", async () => {
    const founder = await createFounder(ctx.baseUrl, { name: "Alex Vault" });
    const partner = await joinPartner(ctx.baseUrl, founder.response.body.profile.duo.inviteCode, {
      name: "Sam Vault",
    });
    const alex = founder.client;
    const sam = partner.client;

    await alex.post("/sales", { amountCents: 250_000, note: "Alex big deal", category: "client" });
    await sam.post("/sales", { amountCents: 310_000, note: "Sam big deal", category: "retainer" });

    // Locked: no snapshot exists for anyone.
    assert.equal((await alex.get("/reveal/current")).status, 409);
    assert.equal((await sam.get("/reveal/current")).status, 409);
    const lockedState = await alex.get("/reveal/state");
    assert.equal(lockedState.body.state.status, "locked");

    // Wrong keys never leak and never arm the room.
    const wrongA = await alex.post("/reveal/arm", { pin: "000000" });
    assert.equal(wrongA.status, 400);
    assert.equal(wrongA.body.error.code, "INVALID_KEY");
    const malformed = await alex.post("/reveal/arm", { pin: "12345" });
    assert.equal(malformed.status, 400);
    assert.equal(malformed.body.error.code, "INVALID_KEY");
    assert.equal((await alex.get("/reveal/state")).body.state.status, "locked");

    // First key: Alex is ready, Sam sees that the partner is ready.
    const first = await alex.post("/reveal/arm", { pin: founder.pin });
    assert.equal(first.status, 200);
    assert.equal(first.body.state.status, "one_ready");
    assert.equal(first.body.state.readyBy, "me");
    assert.equal(first.body.snapshot, null);
    assert.ok(first.body.state.deadline > Date.now() + 80_000);
    assert.ok(first.body.state.deadline <= Date.now() + 90_000 + 1000);
    assert.equal(JSON.stringify(first.body).includes("Sam big deal"), false);
    assert.equal(JSON.stringify(first.body).includes("Alex big deal"), false);

    const samView = await sam.get("/reveal/state");
    assert.equal(samView.body.state.status, "one_ready");
    assert.equal(samView.body.state.readyBy, "partner");

    // Still no shared data while only one key is turned.
    assert.equal((await alex.get("/reveal/current")).status, 409);
    assert.equal((await sam.get("/reveal/current")).status, 409);

    // Re-arming is idempotent and keeps the original deadline.
    const rearm = await alex.post("/reveal/arm", { pin: founder.pin });
    assert.equal(rearm.body.state.status, "one_ready");
    assert.equal(rearm.body.state.deadline, first.body.state.deadline);

    // A wrong second key does not open anything.
    const wrongB = await sam.post("/reveal/arm", { pin: "999999" });
    assert.equal(wrongB.status, 400);
    assert.equal((await alex.get("/reveal/state")).body.state.status, "one_ready");

    // Second key opens both vaults together.
    const second = await sam.post("/reveal/arm", { pin: partner.pin });
    assert.equal(second.status, 200);
    assert.equal(second.body.state.status, "open");
    const snapshot = second.body.snapshot;
    assert.equal(snapshot.members.length, 2);
    assert.ok(snapshot.expiresAt - snapshot.openedAt > 9 * 60_000);
    assert.ok(Math.abs(snapshot.expiresAt - snapshot.openedAt - 10 * 60_000) < 50);

    // Both members can read the identical shared snapshot.
    const alexSnapshot = await alex.get("/reveal/current");
    assert.equal(alexSnapshot.status, 200);
    assert.deepEqual(alexSnapshot.body.snapshot, snapshot);

    const [alexCard, samCard] = snapshot.members;
    assert.equal(alexCard.name, "Alex Vault");
    assert.equal(samCard.name, "Sam Vault");
    // The snapshot mirrors each owner's own private summary for the same day.
    const alexOwn = await alex.get("/sales");
    const samOwn = await sam.get("/sales");
    assert.equal(alexCard.totals.todayCents, alexOwn.body.summary.todayCents);
    assert.equal(samCard.totals.todayCents, samOwn.body.summary.todayCents);
    assert.equal(alexCard.totals.todayCents + samCard.totals.todayCents, 560_000);
    assert.equal(alexCard.totals.allTimeCents, alexOwn.body.summary.allTimeCents);
    assert.equal(samCard.totals.allTimeCents, samOwn.body.summary.allTimeCents);
    assert.equal(alexCard.recent[0].note, "Alex big deal");
    assert.equal(samCard.recent[0].note, "Sam big deal");
    assert.equal(alexCard.daily.length, 7);
    assert.equal(samCard.daily.length, 7);

    // The shared snapshot only carries scorecard fields — no emails, hashes or sessions.
    const serialized = JSON.stringify(snapshot);
    for (const forbidden of [founder.email, partner.email, "password", "hash", "tandem_session"]) {
      assert.equal(serialized.includes(forbidden), false, `snapshot leaked ${forbidden}`);
    }

    // Either member can seal the vaults, for both people at once.
    const sealed = await alex.post("/reveal/close");
    assert.equal(sealed.body.state.status, "locked");
    assert.equal((await sam.get("/reveal/state")).body.state.status, "locked");
    assert.equal((await alex.get("/reveal/current")).status, 409);
    assert.equal((await sam.get("/reveal/current")).status, 409);
    // Sealing when nothing is open is harmless.
    assert.equal((await sam.post("/reveal/close")).body.state.status, "locked");
  });

  test("withdrawing the first key relocks, and the other member cannot withdraw it", async () => {
    const founder = await createFounder(ctx.baseUrl);
    const partner = await joinPartner(ctx.baseUrl, founder.response.body.profile.duo.inviteCode);
    const alex = founder.client;
    const sam = partner.client;

    await alex.post("/reveal/arm", { pin: founder.pin });
    // Sam's cancel is a no-op because Alex holds the active key.
    const ignored = await sam.post("/reveal/cancel");
    assert.equal(ignored.body.state.status, "one_ready");

    const cancelled = await alex.post("/reveal/cancel");
    assert.equal(cancelled.body.state.status, "locked");

    // Sam can now arm first, and Alex sees readyBy=partner.
    const samArms = await sam.post("/reveal/arm", { pin: partner.pin });
    assert.equal(samArms.body.state.readyBy, "me");
    assert.equal((await alex.get("/reveal/state")).body.state.readyBy, "partner");
  });

  test("a duo without a partner cannot arm a reveal", async () => {
    const founder = await createFounder(ctx.baseUrl);
    const res = await founder.client.post("/reveal/arm", { pin: founder.pin });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, "PARTNER_MISSING");
    assert.equal((await founder.client.get("/reveal/current")).status, 409);
  });

  test("changing a reveal key needs the login password and seals an open room", async () => {
    const founder = await createFounder(ctx.baseUrl);
    const partner = await joinPartner(ctx.baseUrl, founder.response.body.profile.duo.inviteCode);
    const alex = founder.client;
    const sam = partner.client;

    // Open the room first.
    await alex.post("/reveal/arm", { pin: founder.pin });
    const open = await sam.post("/reveal/arm", { pin: partner.pin });
    assert.equal(open.body.state.status, "open");

    // Wrong login password and malformed keys are rejected without changing anything.
    const wrongPassword = await sam.post("/me/reveal-pin", { password: "not-my-password", newPin: "654321" });
    assert.equal(wrongPassword.status, 401);
    assert.equal(wrongPassword.body.error.code, "INVALID_PASSWORD");
    const badFormat = await sam.post("/me/reveal-pin", { password: partner.password, newPin: "12" });
    assert.equal(badFormat.status, 400);
    assert.equal((await sam.get("/reveal/state")).body.state.status, "open");

    // A successful key change seals the open room for both members.
    const changed = await sam.post("/me/reveal-pin", { password: partner.password, newPin: "654321" });
    assert.equal(changed.status, 200);
    assert.equal(changed.body.ok, true);
    assert.equal(changed.body.revealState.status, "locked");
    assert.equal((await alex.get("/reveal/state")).body.state.status, "locked");
    assert.equal((await alex.get("/reveal/current")).status, 409);

    // The old key no longer works; the new key does.
    const oldKey = await sam.post("/reveal/arm", { pin: partner.pin });
    assert.equal(oldKey.status, 400);
    const newKey = await sam.post("/reveal/arm", { pin: "654321" });
    assert.equal(newKey.status, 200);
    assert.equal(newKey.body.state.status, "one_ready");

    // Changing a key while holding the only active key withdraws it.
    const before = await alex.get("/reveal/state");
    assert.equal(before.body.state.status, "one_ready");
    const samChangesWhileReady = await sam.post("/me/reveal-pin", { password: partner.password, newPin: "777888" });
    assert.equal(samChangesWhileReady.status, 200);
    assert.equal(samChangesWhileReady.body.revealState.status, "locked");
  });

  test("too many wrong keys are rate limited", async () => {
    const founder = await createFounder(ctx.baseUrl);
    await joinPartner(ctx.baseUrl, founder.response.body.profile.duo.inviteCode);
    let sawLimit = false;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const res = await founder.client.post("/reveal/arm", { pin: "000000" });
      if (res.status === 429) {
        sawLimit = true;
        assert.equal(res.body.error.code, "TOO_MANY_ATTEMPTS");
        assert.ok(Number(res.headers.get("retry-after")) > 0);
        break;
      }
      assert.equal(res.status, 400);
    }
    assert.equal(sawLimit, true, "expected the 9th+ wrong key attempt to be rate limited");
  });
});

describe("realtime events", () => {
  test("state, directory and nudge events flow over SSE without carrying sale data", async () => {
    const founder = await createFounder(ctx.baseUrl, { name: "Riley Sender" });
    const alexStream = await openEventStream(ctx.baseUrl, founder.client.cookie);
    try {
      assert.equal(alexStream.response.status, 200);
      assert.match(alexStream.response.headers.get("content-type"), /text\/event-stream/);

      const initial = await alexStream.waitFor((event) => event.event === "state");
      assert.equal(initial.data.status, "locked");

      // Joining partner triggers a directory event for the founder.
      const partner = await joinPartner(ctx.baseUrl, founder.response.body.profile.duo.inviteCode, {
        name: "Morgan Joiner",
      });
      const directory = await alexStream.waitFor((event) => event.event === "directory");
      assert.equal(directory.data.changed, true);

      const samStream = await openEventStream(ctx.baseUrl, partner.client.cookie);
      try {
        // Presence shows up in state events for both members.
        const alexPresence = await alexStream.waitFor(
          (event) => event.event === "state" && event.data.onlineUserIds.length === 2,
        );
        assert.equal(alexPresence.data.onlineUserIds.length, 2);
        const samPresence = await samStream.waitFor(
          (event) => event.event === "state" && event.data.onlineUserIds.length === 2,
        );
        assert.equal(samPresence.data.status, "locked");

        // Create private sales — nothing about them may appear on the stream.
        await founder.client.post("/sales", { amountCents: 424_242, note: "TOP-SECRET-ALEX", category: "client" });
        await partner.client.post("/sales", { amountCents: 535_353, note: "TOP-SECRET-SAM", category: "client" });

        // First key: Alex gets readyBy=me, Sam gets readyBy=partner.
        const alexMark = alexStream.events.length;
        const samMark = samStream.events.length;
        await founder.client.post("/reveal/arm", { pin: founder.pin });
        const alexOne = await alexStream.waitFor(
          (event) => event.event === "state" && event.data.status === "one_ready",
          3000,
          alexMark,
        );
        const samOne = await samStream.waitFor(
          (event) => event.event === "state" && event.data.status === "one_ready",
          3000,
          samMark,
        );
        assert.equal(alexOne.data.readyBy, "me");
        assert.equal(samOne.data.readyBy, "partner");

        // Second key: both receive an "open" state automatically.
        const alexMark2 = alexStream.events.length;
        const samMark2 = samStream.events.length;
        await partner.client.post("/reveal/arm", { pin: partner.pin });
        const alexOpen = await alexStream.waitFor(
          (event) => event.event === "state" && event.data.status === "open",
          3000,
          alexMark2,
        );
        const samOpen = await samStream.waitFor(
          (event) => event.event === "state" && event.data.status === "open",
          3000,
          samMark2,
        );
        assert.equal(alexOpen.data.openedAt, samOpen.data.openedAt);
        assert.equal(typeof alexOpen.data.expiresAt, "number");

        // Sealing emits a locked state with a notice.
        const alexMark3 = alexStream.events.length;
        await founder.client.post("/reveal/close");
        const sealed = await alexStream.waitFor(
          (event) => event.event === "state" && event.data.status === "locked" && event.data.notice === "sealed",
          3000,
          alexMark3,
        );
        assert.equal(sealed.data.notice, "sealed");

        // Nudges reach only the partner's stream.
        await sleep(20);
        const samNudgeMark = samStream.events.length;
        const nudge = await founder.client.post("/nudge");
        assert.equal(nudge.status, 200);
        const received = await samStream.waitFor((event) => event.event === "nudge", 3000, samNudgeMark);
        assert.equal(received.data.from.name, "Riley Sender");
        const immediateRepeat = await founder.client.post("/nudge");
        assert.equal(immediateRepeat.status, 429);
        assert.equal(immediateRepeat.body.error.code, "SLOW_DOWN");

        // No event ever included sale notes or amounts.
        const allStreamData = JSON.stringify([...alexStream.events, ...samStream.events]);
        assert.equal(allStreamData.includes("TOP-SECRET"), false);
        assert.equal(allStreamData.includes("424242"), false);
        assert.equal(allStreamData.includes("535353"), false);
      } finally {
        await samStream.close();
      }
    } finally {
      await alexStream.close();
    }
  });

  test("nudging an offline partner or without a partner fails cleanly", async () => {
    const founder = await createFounder(ctx.baseUrl);
    await joinPartner(ctx.baseUrl, founder.response.body.profile.duo.inviteCode);
    const offline = await founder.client.post("/nudge");
    assert.equal(offline.status, 409);
    assert.equal(offline.body.error.code, "PARTNER_OFFLINE");

    const solo = await createFounder(ctx.baseUrl);
    const missing = await solo.client.post("/nudge");
    assert.equal(missing.status, 409);
    assert.equal(missing.body.error.code, "PARTNER_MISSING");
  });
});

describe("demo duo", () => {
  test("demo members already have private, fleshed-out ledgers", async () => {
    const alex = createClient(ctx.baseUrl);
    const sam = createClient(ctx.baseUrl);
    await alex.post("/auth/demo", { role: "alex" });
    await sam.post("/auth/demo", { role: "sam" });

    const alexVault = await alex.get("/sales");
    const samVault = await sam.get("/sales");
    assert.ok(alexVault.body.sales.length >= 4);
    assert.ok(samVault.body.sales.length >= 4);
    assert.ok(alexVault.body.summary.monthCents > 0);
    assert.ok(samVault.body.summary.monthCents > 0);
    assert.ok(alexVault.body.summary.daily.length === 7);

    // Neither demo member can see the other's entries before a reveal.
    const alexIds = new Set(alexVault.body.sales.map((sale) => sale.id));
    for (const sale of samVault.body.sales) assert.equal(alexIds.has(sale.id), false);

    // Demo keys shown on the sign-in screen work.
    const keys = [
      [alex, "246810"],
      [sam, "135790"],
    ];
    const a = await alex.post("/reveal/arm", { pin: keys[0][1] });
    assert.equal(a.status, 200);
    assert.equal(a.body.state.status, "one_ready");
    const b = await sam.post("/reveal/arm", { pin: keys[1][1] });
    assert.equal(b.status, 200);
    assert.equal(b.body.state.status, "open");
    assert.equal(b.body.snapshot.members.length, 2);
    await alex.post("/reveal/close");
  });
});

void uniqueEmail;
