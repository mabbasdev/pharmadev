import "server-only";

import { execFile } from "node:child_process";
import { timingSafeEqual } from "node:crypto";
import { join } from "node:path";
import { promisify } from "node:util";
import { isDevelopment } from "./development";

const run = promisify(execFile);

export const qaOperations = ["backup", "reset", "bootstrap", "medicines", "basic-configuration"] as const;
export type QaOperation = typeof qaOperations[number];

function connection() {
  const key = process.env.PHARMADEV_QA_ADMIN_KEY;
  if (!isDevelopment() || !key || key.length < 32) return null;
  try {
    const qa = new URL(process.env.PHARMADEV_QA_DATABASE_URL ?? "");
    const app = new URL(process.env.DATABASE_URL ?? "");
    // Neon’s direct and pooler endpoints can refer to the same branch.
    const directHost = (url: URL) => url.hostname.replace(/-pooler(?=\.)/, "");
    const postgres = (url: URL) => ["postgres:", "postgresql:"].includes(url.protocol);
    if (!postgres(qa) || !postgres(app) || qa.hostname !== directHost(qa) ||
        !qa.hostname || qa.pathname.length < 2 || !qa.username ||
        qa.hostname !== directHost(app) || qa.pathname !== app.pathname ||
        (qa.port || "5432") !== (app.port || "5432")) return null;

    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
      ["PATH", "Path", "SystemRoot", "WINDIR", "PATHEXT", "LD_LIBRARY_PATH", "HOME", "APPDATA", "TMP", "TEMP"].includes(name)));
    return { key, env: {
      ...env,
      PGHOST: qa.hostname, PGPORT: qa.port || "5432", PGDATABASE: decodeURIComponent(qa.pathname.slice(1)),
      PGUSER: decodeURIComponent(qa.username), PGPASSWORD: decodeURIComponent(qa.password),
      PGSSLMODE: qa.searchParams.get("sslmode") ?? "require",
      PGCHANNELBINDING: qa.searchParams.get("channel_binding") ?? "prefer",
      PGCONNECT_TIMEOUT: "10", PGAPPNAME: "pharmadev-qa-admin", NODE_ENV: "development" as const,
    } };
  } catch {
    return null;
  }
}

export function qaToolsConfigured() {
  return connection() !== null;
}

export function authorizeQaTool(candidate: unknown) {
  const target = connection();
  if (!target || typeof candidate !== "string") return null;
  const supplied = Buffer.from(candidate);
  const expected = Buffer.from(target.key);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected) ? target.env : null;
}

export async function runQaTool(operation: QaOperation, env: NodeJS.ProcessEnv, signal: AbortSignal) {
  const options = { env, signal, timeout: 120_000, maxBuffer: 64 * 1024 * 1024, encoding: "buffer" as const, windowsHide: true };
  if (operation === "backup") {
    const { stdout } = await run("pg_dump", ["--no-password", "--format=custom", "--no-owner", "--no-acl"], options);
    return stdout;
  }
  await run("psql", ["--no-password", "--no-psqlrc", "--set=ON_ERROR_STOP=1",
    ...(operation === "reset" ? ["--set=qa_reset_confirmation=RESET PHARMADEV QA"] : []),
    "--file", join(process.cwd(), "db", "qa", operation + ".sql")], options);
}
