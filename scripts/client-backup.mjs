import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { resolve, join } from "node:path";
import pg from "pg";

async function main() {
  const direct = new URL(process.env.PHARMADEV_BACKUP_DATABASE_URL ?? "");
  const app = new URL(process.env.DATABASE_URL ?? "");
  const postgres = url => ["postgres:", "postgresql:"].includes(url.protocol);
  const endpoint = hostname => hostname.replace(/-pooler(?=\.)/, "");
  if (!postgres(direct) || !postgres(app) || endpoint(direct.hostname) !== direct.hostname ||
      endpoint(app.hostname) !== direct.hostname || direct.pathname !== app.pathname ||
      (direct.port || "5432") !== (app.port || "5432")) {
    throw new Error("Set PHARMADEV_BACKUP_DATABASE_URL to the direct connection for this client's DATABASE_URL.");
  }
  const database = new pg.Client({ connectionString: direct.toString(), connectionTimeoutMillis: 10000 });
  await database.connect();
  let name;
  try {
    const result = await database.query("SELECT name FROM public.distributors WHERE code=$1", [
      process.env.PHARMADEV_DISTRIBUTOR_CODE?.trim() || "primary-distributor",
    ]);
    name = result.rows[0]?.name;
  } finally {
    await database.end();
  }
  if (!name) throw new Error("The selected database does not contain this distributor.");
  const slug = name.normalize("NFKD").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 80) || "client";
  const directory = resolve(process.argv[2] || "backups");
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const staging = await mkdtemp(join(directory, ".pharmadev-"));
  const partial = join(staging, "database.dump");
  try {
    await new Promise((resolveDump, rejectDump) => {
      const child = spawn("pg_dump", ["--no-password", "--format=custom", "--no-owner", "--no-acl", "--file", partial], {
        stdio: ["ignore", "ignore", "inherit"],
        env: {
          ...process.env,
          PGHOST: direct.hostname, PGPORT: direct.port || "5432",
          PGDATABASE: decodeURIComponent(direct.pathname.slice(1)),
          PGUSER: decodeURIComponent(direct.username), PGPASSWORD: decodeURIComponent(direct.password),
          PGSSLMODE: direct.searchParams.get("sslmode") || "require",
          PGCHANNELBINDING: direct.searchParams.get("channel_binding") || "prefer",
          PGCONNECT_TIMEOUT: "10",
        },
      });
      child.on("error", error => rejectDump(new Error(error.code === "ENOENT" ? "Install PostgreSQL client tools and add pg_dump to PATH." : "Could not start pg_dump.")));
      child.on("close", code => code === 0 ? resolveDump() : rejectDump(new Error("pg_dump failed. Check the connection and PostgreSQL client version.")));
    });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const file = join(directory, `pharmadev-${slug}-${stamp}.dump`);
    await rename(partial, file);
    console.log(file);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

main().catch(error => {
  console.error(error.code || error instanceof TypeError ? "Backup failed. Check the direct Neon connection and workspace settings." : error.message);
  process.exitCode = 1;
});
