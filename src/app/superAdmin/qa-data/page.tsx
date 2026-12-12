import { readFile } from "node:fs/promises";
import { join } from "node:path";
import Link from "next/link";
import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/access";
import { CodePanel } from "../help/code-panel";

export const metadata: Metadata = { title: "QA Data", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const seeds = [
  { file: "warehouses.sql", title: "Warehouses", description: "Adds the Main, East and Temporary warehouses." },
  { file: "medicines.sql", title: "Medicines", description: "Adds Medicine A–H and the catalog records they need. Apply on a workspace with no inventory documents or purchase orders." },
  { file: "basic-configuration.sql", title: "Basic operating data", description: "Adds sample customers, suppliers and configuration. Apply after the medicine seed. Email remains off unless you edit the script and provide a test inbox." },
  { file: "companies.sql", title: "Supplier company profiles", description: "Run after Basic operating data. Fills blank profile fields for Company A and Company B and links unassigned QA medicines to them." },
];

export default async function QaDataPage() {
  await requireAdmin();
  const panels = await Promise.all(seeds.map(async ({ file, ...panel }) =>
    ({ ...panel, code: await readFile(join(process.cwd(), "db", "qa", file), "utf8") })));
  return <main className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-8">
    <Link href="/superAdmin" className="text-sm font-medium text-primary">Back to Super Admin</Link>
    <header className="space-y-2 rounded-2xl border bg-card p-6">
      <h1 className="text-2xl font-bold">QA Data</h1>
      <p className="text-sm text-muted-foreground">Run these seeds in order on an isolated PharmaDev QA branch. See <Link href="/superAdmin/getting-started" className="text-primary underline">Getting Started</Link> for the database and workspace setup.</p>
    </header>
    {panels.map((panel, index) => <CodePanel key={panel.title} {...panel} title={`${index + 1}. ${panel.title}`}/>)}
  </main>;
}
