import { setTimeout as wait } from "node:timers/promises";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd(), true);
const secret = process.env.EXPIRY_CRON_SECRET;
const checks = { seconds: 30, timeout: 75 };
const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);

function endpoint() {
  const url = new URL(process.argv[2] || "http://localhost:3000");
  if (url.username || url.password ||
      (url.protocol !== "https:" && !(url.protocol === "http:" && loopbackHosts.has(url.hostname)))) {
    throw new Error("Use an HTTPS app origin or a local HTTP origin.");
  }
  return new URL("/api/expiry-email", url);
}

async function watch() {
  if (!secret || secret.length < 24) throw new Error("Set EXPIRY_CRON_SECRET in .env.local (at least 24 characters).");
  const url = endpoint();
  console.log(`Checking ${url.origin} for scheduled alert digests every ${checks.seconds} seconds. Press Ctrl+C to stop.`);
  while (true) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${secret}` },
        redirect: "error",
        signal: AbortSignal.timeout(checks.timeout * 1000),
      });
      if (response.status === 401) {
        throw new Error("The app rejected EXPIRY_CRON_SECRET. Check that the worker and server use the same value.");
      }
      const { state, notices } = await response.json();
      if (typeof state === "string") {
        const count = Number.isInteger(notices) ? ` (${notices} alerts)` : "";
        console.log(`[${new Date().toISOString()}] ${state}${count}`);
      } else {
        console.error(`[${new Date().toISOString()}] Unexpected response (HTTP ${response.status}).`);
      }
    } catch (error) {
      if (error instanceof Error && error.message.includes("rejected EXPIRY_CRON_SECRET")) throw error;
      console.error(`[${new Date().toISOString()}] Could not check the digest. Confirm the app is running. Retrying.`);
    }
    await wait(checks.seconds * 1000);
  }
}

watch().catch(error => {
  console.error(error instanceof Error ? error.message : "Could not start the digest watcher.");
  process.exitCode = 1;
});
