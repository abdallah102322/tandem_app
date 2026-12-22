import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { createApp } from "./app.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const port = Number(process.env.PORT) || 3001;
const dataDir = resolve(process.env.DATA_DIR || join(root, "data"));
const dbPath = process.env.DB_PATH || join(dataDir, "tandem.sqlite");
const staticDir = join(root, "dist");

const instance = createApp({ dbPath, staticDir });

const server = instance.app.listen(port, () => {
  const demo = process.env.DEMO_MODE !== "false";
  console.log(`\n  TANDEM is running → http://localhost:${port}`);
  console.log(`  Database: ${dbPath}${demo ? "  ·  Demo duo enabled" : ""}\n`);
});

server.requestTimeout = 0;
server.headersTimeout = 65_000;
server.keepAliveTimeout = 65_000;

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n[tandem] ${signal} received, closing…`);
  instance.reveal.shutdown();
  instance.hub.close();
  server.close(() => {
    instance.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 2500).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
