import test, { after, before, describe } from "node:test";
import assert from "node:assert/strict";
import { createFounder, joinPartner, openEventStream, sleep, startServer } from "./helpers.js";

// Short enough that the suite stays quick, long enough that a busy machine
// (CI, parallel browser runs) doesn't expire a window between two requests.
const ARM_WINDOW = 600;
const OPEN_WINDOW = 1000;

let ctx;

before(async () => {
  ctx = await startServer({ armWindowMs: ARM_WINDOW, openWindowMs: OPEN_WINDOW });
});

after(async () => {
  await ctx.stop();
});

describe("reveal windows (accelerated timers)", () => {
  test("an unmatched first key expires on its own and relocks", async () => {
    const founder = await createFounder(ctx.baseUrl, { name: "Timer Alex" });
    const partner = await joinPartner(ctx.baseUrl, founder.response.body.profile.duo.inviteCode, {
      name: "Timer Sam",
    });
    const alex = founder.client;
    const sam = partner.client;

    const stream = await openEventStream(ctx.baseUrl, alex.cookie);
    try {
      await stream.waitFor((event) => event.event === "state");

      const armed = await alex.post("/reveal/arm", { pin: founder.pin });
      assert.equal(armed.body.state.status, "one_ready");
      const remaining = armed.body.state.deadline - Date.now();
      assert.ok(remaining > 0 && remaining <= ARM_WINDOW, `deadline should be within the short window, got ${remaining}`);

      const expired = await stream.waitFor(
        (event) =>
          event.event === "state" && event.data.status === "locked" && event.data.notice === "window_expired",
      );
      assert.equal(expired.data.notice, "window_expired");

      const state = await sam.get("/reveal/state");
      assert.equal(state.body.state.status, "locked");
      assert.equal((await alex.get("/reveal/current")).status, 409);

      // A late second key cannot open anything — it starts a brand-new window instead.
      const late = await sam.post("/reveal/arm", { pin: partner.pin });
      assert.equal(late.body.state.status, "one_ready");
      assert.equal(late.body.state.readyBy, "me");
      assert.equal(late.body.snapshot, null);
      await sam.post("/reveal/cancel");
    } finally {
      await stream.close();
    }
  });

  test("an open room auto-seals after its window and the snapshot disappears", async () => {
    const founder = await createFounder(ctx.baseUrl);
    const partner = await joinPartner(ctx.baseUrl, founder.response.body.profile.duo.inviteCode);
    const alex = founder.client;
    const sam = partner.client;

    const alexStream = await openEventStream(ctx.baseUrl, alex.cookie);
    const samStream = await openEventStream(ctx.baseUrl, sam.cookie);
    try {
      await alexStream.waitFor((event) => event.event === "state");
      await samStream.waitFor((event) => event.event === "state");

      await alex.post("/sales", { amountCents: 10_000, note: "Timer note", category: "client" });
      await sam.post("/sales", { amountCents: 20_000, note: "Timer note", category: "client" });

      await alex.post("/reveal/arm", { pin: founder.pin });
      const opened = await sam.post("/reveal/arm", { pin: partner.pin });
      assert.equal(opened.body.state.status, "open");
      const expiresAt = opened.body.state.expiresAt;
      assert.ok(expiresAt - opened.body.state.openedAt > 0);

      // While open, both members can read the snapshot.
      assert.equal((await alex.get("/reveal/current")).status, 200);
      assert.equal((await sam.get("/reveal/current")).status, 200);

      // Both streams receive the automatic seal.
      const [alexSealed, samSealed] = await Promise.all([
        alexStream.waitFor(
          (event) => event.event === "state" && event.data.status === "locked" && event.data.notice === "expired",
        ),
        samStream.waitFor(
          (event) => event.event === "state" && event.data.status === "locked" && event.data.notice === "expired",
        ),
      ]);
      assert.equal(alexSealed.data.notice, "expired");
      assert.equal(samSealed.data.notice, "expired");
      assert.ok(Date.now() >= expiresAt - 5);

      // After sealing, the shared snapshot is gone from the server.
      assert.equal((await alex.get("/reveal/current")).status, 409);
      assert.equal((await sam.get("/reveal/current")).status, 409);
      assert.equal((await alex.get("/reveal/state")).body.state.status, "locked");

      // Sale data is still private to each owner afterwards.
      const alexVault = await alex.get("/sales");
      assert.equal(alexVault.body.sales.length, 1);
      assert.equal(alexVault.body.sales[0].amountCents, 10_000);
    } finally {
      await alexStream.close();
      await samStream.close();
    }
  });

  test("the open timer starts at the moment the second key turns", async () => {
    const founder = await createFounder(ctx.baseUrl);
    const partner = await joinPartner(ctx.baseUrl, founder.response.body.profile.duo.inviteCode);
    const alex = founder.client;
    const sam = partner.client;

    await alex.post("/reveal/arm", { pin: founder.pin });
    await sleep(ARM_WINDOW * 0.25);
    const before = Date.now();
    const opened = await sam.post("/reveal/arm", { pin: partner.pin });
    assert.equal(opened.body.state.status, "open");
    assert.ok(opened.body.state.openedAt >= before - 50);
    assert.equal(opened.body.state.expiresAt - opened.body.state.openedAt, OPEN_WINDOW);
    assert.ok(opened.body.state.expiresAt > Date.now());
    await alex.post("/reveal/close");
  });
});
