import { readFile } from "node:fs/promises";
import { join } from "node:path";
import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft, BookOpen, Database } from "lucide-react";
import { requireAdmin } from "@/lib/auth/access";
import { developmentConnection } from "@/lib/db/development";
import { qaToolsConfigured } from "@/lib/db/qa-tools";
import { readFeatureSettings } from "@/lib/features/settings";
import { featureGroups, featurePolicy } from "@/lib/features/definitions";
import DatabaseTools from "../database-tools";
import { CodePanel } from "./code-panel";

export const metadata: Metadata = { title: "Database help book", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const literal = (value: string) => `convert_from(decode('${Buffer.from(value).toString("hex")}','hex'),'UTF8')`;
const substitute = (file: string, name: string, original: string, value: string) =>
  file.replace(`'${name}', '${original}'`, `'${name}', ${literal(value)}`);
const readSql = (file: string) => readFile(join(process.cwd(), "db", "qa", file), "utf8");

export default async function DatabaseHelp() {
  await requireAdmin();
  const { distributor } = developmentConnection();
  const { distributorName, currency, policies } = await readFeatureSettings();
  const [resetTemplate, configTemplate, qaMedicines, qaData] = await Promise.all([
    readSql("reset.sql"), readSql("bootstrap.sql"), readSql("medicines.sql"), readSql("basic-configuration.sql"),
  ]);
  const reset = substitute(substitute(resetTemplate, "pharmadev.reset_code", "primary-distributor", distributor),
    "pharmadev.reset_name", "PharmaDev QA", distributorName);
  const config = substitute(substitute(substitute(configTemplate, "pharmadev.seed_code", "primary-distributor", distributor),
    "pharmadev.seed_name", "CLIENT LEGAL NAME", distributorName), "pharmadev.seed_currency", "PKR", currency);
  const rows = featureGroups.flatMap(({ feature, children }) => [feature, ...children]).map(({ key }) => {
    const policy = featurePolicy(key, policies);
    return `  ('${key}', ${policy.enabled}, ${policy.hidden})`;
  }).join(",\n");
  const moduleSql = `INSERT INTO public.distributor_feature_flags(distributor_id, feature_key, enabled, hidden)
SELECT d.id, flags.key, flags.enabled, flags.hidden
FROM (VALUES\n${rows}\n) AS flags(key, enabled, hidden)
CROSS JOIN public.distributors d
WHERE d.code = ${literal(distributor)}
ON CONFLICT (distributor_id, feature_key)
DO UPDATE SET enabled=excluded.enabled, hidden=excluded.hidden, updated_at=now();`;

  return <div className="min-h-dvh bg-soft-bg">
    <main className="mx-auto grid max-w-4xl gap-5 px-4 py-6 sm:px-8">
      <Link href="/superAdmin" className="inline-flex w-fit items-center gap-2 text-sm font-medium text-primary"><ArrowLeft className="size-4"/>Super Admin</Link>
      <header className="space-y-2 rounded-2xl border bg-card p-5 sm:p-6">
        <BookOpen className="size-6 text-primary" aria-hidden="true"/>
        <h1 className="text-2xl font-bold">Database help book</h1>
        <p className="text-sm text-muted-foreground">{distributorName} · {distributor} · {currency}</p>
      </header>

      <section className="grid gap-3" aria-label="Backup">
        <h2 className="flex items-center gap-2 text-lg font-semibold"><Database className="size-5"/>Backup</h2>
        <CodePanel title="Save a full PostgreSQL backup" description="On your computer, install PostgreSQL client tools and set the direct Neon URL in PHARMADEV_BACKUP_DATABASE_URL. Run this command from the repository. Use .env.local in the command if that is your local file. The archive includes schema and data, with the distributor name in its filename."
          code="node --env-file=.env scripts/client-backup.mjs"/>
        {qaToolsConfigured() && <DatabaseTools/>}
      </section>

      <section className="grid gap-3" aria-label="Setup and recovery">
        <h2 className="text-lg font-semibold">Setup and recovery</h2>
        <CodePanel title="Reset all PharmaDev data" description="Download a full backup first. This erases all PharmaDev rows, including users and sessions, and preserves the schema. On the confirmed database, replace TYPE CONFIRMATION HERE with RESET ALL PHARMADEV DATA before running it. Save the setup and admin commands before resetting because this page requires an admin login." code={reset}/>
        <CodePanel title="Base distributor settings" description="Run this after migrating an empty database or after a data reset. It restores required lookups and initial settings. Existing saved settings take precedence." code={config}/>
        <CodePanel title="Current module settings" description="This SQL captures the module policies shown for this distributor. Save it before a reset and run it after the base settings to restore the policies." code={moduleSql}/>
        <CodePanel title="Generate admin account SQL" description="Set PHARMADEV_ADMIN_EMAIL in your local environment file, then run the command and enter a fresh admin password at the hidden prompt. Paste the generated SQL in Neon. Use .env.local in the command if that is your local file." code="node --env-file=.env scripts/admin-account-sql.mjs"/>
      </section>

      <section className="grid gap-3" aria-label="QA data">
        <h2 className="text-lg font-semibold">QA data</h2>
        <p className="text-sm text-muted-foreground">Use an isolated test database bootstrapped as PharmaDev QA with the primary-distributor code and PKR currency.</p>
        <CodePanel title="QA medicines" description="Run this first to load Medicine A through H on the isolated QA database." code={qaMedicines}/>
        <CodePanel title="QA customers, warehouses and operating data" description="Run after the QA medicines. The fixtures provide sample customers, warehouses, and configuration for testing. Keep email delivery off until you supply a test inbox." code={qaData}/>
      </section>
    </main>
  </div>;
}
