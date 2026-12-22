import { once } from "node:events";
import { createApp } from "../server/app.js";

/** Boot an isolated in-memory Tandem server on an ephemeral port. */
export async function startServer(options = {}) {
  const instance = createApp({ dbPath: ":memory:", demo: true, ...options });
  const server = instance.app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api`;
  return {
    instance,
    baseUrl,
    async stop() {
      instance.close();
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

/**
 * A tiny cookie-jar HTTP client. Each instance simulates one phone/browser.
 */
export function createClient(baseUrl) {
  let cookie = "";

  async function request(method, path, body, extraHeaders = {}) {
    const headers = { ...extraHeaders };
    if (cookie) headers.cookie = cookie;
    let payload;
    if (body !== undefined) {
      if (typeof body === "string") {
        payload = body;
      } else {
        headers["content-type"] = "application/json";
        payload = JSON.stringify(body);
      }
    }
    const response = await fetch(baseUrl + path, { method, headers, body: payload });
    for (const raw of response.headers.getSetCookie?.() ?? []) {
      const pair = raw.split(";")[0];
      if (pair.startsWith("tandem_session=")) {
        cookie = pair.endsWith("=") ? "" : pair;
      }
    }
    const text = await response.text();
    let parsed = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
    }
    return { status: response.status, body: parsed, headers: response.headers };
  }

  return {
    get cookie() {
      return cookie;
    },
    get: (path, headers) => request("GET", path, undefined, headers),
    post: (path, body, headers) => request("POST", path, body ?? {}, headers),
    patch: (path, body, headers) => request("PATCH", path, body ?? {}, headers),
    delete: (path, headers) => request("DELETE", path, undefined, headers),
  };
}

let counter = 0;
export function uniqueEmail(prefix) {
  counter += 1;
  return `${prefix}.${counter}.${Date.now().toString(36)}@example.test`;
}

/** Register a fresh duo with one member (the founder). */
export async function createFounder(baseUrl, overrides = {}) {
  const client = createClient(baseUrl);
  const email = overrides.email ?? uniqueEmail("founder");
  const payload = {
    mode: "create",
    name: "Riley Founder",
    email,
    password: "correct-horse-9",
    duoName: "Test Duo",
    pin: "112233",
    ...overrides,
  };
  const response = await client.post("/auth/register", payload);
  return { client, response, email, password: payload.password, pin: payload.pin };
}

/** Register the second member of a duo using its invite code. */
export async function joinPartner(baseUrl, inviteCode, overrides = {}) {
  const client = createClient(baseUrl);
  const email = overrides.email ?? uniqueEmail("partner");
  const payload = {
    mode: "join",
    name: "Jordan Partner",
    email,
    password: "another-secret-7",
    pin: "445566",
    inviteCode,
    ...overrides,
  };
  const response = await client.post("/auth/register", payload);
  return { client, response, email, password: payload.password, pin: payload.pin };
}

/** Open an SSE stream and collect parsed events. */
export async function openEventStream(baseUrl, cookie) {
  const controller = new AbortController();
  const response = await fetch(`${baseUrl}/events`, {
    headers: { cookie, accept: "text/event-stream" },
    signal: controller.signal,
  });
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const events = [];
  const waiters = new Set();
  let buffer = "";

  const pump = (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let index;
        while ((index = buffer.indexOf("\n\n")) !== -1) {
          const raw = buffer.slice(0, index);
          buffer = buffer.slice(index + 2);
          let event = "message";
          let data = "";
          for (const line of raw.split("\n")) {
            if (line.startsWith("event:")) event = line.slice(6).trim();
            else if (line.startsWith("data:")) data += line.slice(5).trim();
          }
          if (!data) continue;
          events.push({ event, data: JSON.parse(data) });
          for (const wake of [...waiters]) wake();
        }
      }
    } catch {
      /* aborted */
    }
  })();

  async function waitFor(predicate, timeoutMs = 3000, fromIndex = 0) {
    const started = Date.now();
    for (;;) {
      const found = events.slice(fromIndex).find(predicate);
      if (found) return found;
      if (Date.now() - started > timeoutMs) {
        throw new Error(`Timed out waiting for SSE event. Seen: ${JSON.stringify(events)}`);
      }
      await new Promise((resolve) => {
        const wake = () => {
          clearTimeout(timer);
          waiters.delete(wake);
          resolve();
        };
        const timer = setTimeout(wake, 60);
        waiters.add(wake);
      });
    }
  }

  return {
    response,
    events,
    waitFor,
    async close() {
      controller.abort();
      try {
        await reader.cancel();
      } catch {
        /* already closed */
      }
      await pump;
    },
  };
}

export async function sleep(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}
