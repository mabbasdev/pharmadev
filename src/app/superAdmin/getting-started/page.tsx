import Link from "next/link";
import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/access";
import { CodePanel } from "../help/code-panel";

export const metadata: Metadata = { title: "Getting Started", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function GettingStartedPage() {
  await requireAdmin();
  return <main className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-8">
    <Link href="/superAdmin" className="text-sm font-medium text-primary">Back to Super Admin</Link>
    <header className="space-y-2 rounded-2xl border bg-card p-6">
      <h1 className="text-2xl font-bold">Getting Started</h1>
      <p className="text-sm text-muted-foreground">Register a client, manage access, and maintain the workspace.</p>
    </header>
    <section className="space-y-3 rounded-xl border bg-card p-5">
      <h2 className="font-semibold">Register a client</h2>
      <ol className="list-decimal space-y-2 pl-5 text-sm">
        <li>Create a Neon project, an ImageKit account if the workspace uses images, and a hosting deployment for the client. Configure the domain and environment values from <code>client.env.example</code>. Use a unique access secret and activation key.</li>
        <li>Run migrations 001–029 in order on a new database. Apply any missing migrations on an existing database. Run <code>db/qa/bootstrap.sql</code> to fill missing basic settings.</li>
        <li>The distributor creates seller logins from <strong>Sellers</strong> in the workspace. Use <strong>Settings → Security</strong> to reset a seller password.</li>
        <li>Set <code>PHARMADEV_ADMIN_EMAIL</code> in the environment. Run the admin SQL generator below, then execute its output in the client’s database.</li>
        <li>Open the private activation link <code>/access/activate#YOUR_ACTIVATION_KEY</code> and sign in. In local development, the exact <code>/superAdmin</code> route shows the activation link before sign-in. You have ten minutes after activation to sign in.</li>
        <li>Open <Link href="/superAdmin#configuration" className="text-primary underline">Configuration</Link>, register the legal distributor name, and select its currency. The form initializes the required workspace settings.</li>
        <li>Use <Link href="/superAdmin#client-access" className="text-primary underline">Client access</Link> to generate and run staff account SQL. Test the staff login and module visibility in a separate browser session.</li>
      </ol>
    </section>
    <CodePanel title="Generate admin account SQL" description="Run from the project root with Node.js. The generator prompts for the password and prints SQL for the selected client’s PostgreSQL database." code="node --env-file=.env.local scripts/admin-account-sql.mjs"/>
    <section className="space-y-3 rounded-xl border bg-card p-5">
      <h2 className="font-semibold">Manage modules and accounts</h2>
      <p className="text-sm">Hide removes a module from navigation and makes its URL unavailable. Disable leaves the navigation entry visible and shows an access message. Parent settings also affect submodules. New workspaces start with the standard module defaults. To use those defaults on an existing workspace, apply the explicit SQL in <Link href="/superAdmin/help" className="text-primary underline">Database tools</Link>.</p>
      <p className="text-sm">Use Client access to manage the browser limit, revoke staff or browser access, and send notices. If admin activation expires, open the private activation link again.</p>
    </section>
    <section className="space-y-3 rounded-xl border bg-card p-5">
      <h2 className="font-semibold">Back up, verify, and reset</h2>
      <ol className="list-decimal space-y-2 pl-5 text-sm">
        <li>Install PostgreSQL client tools and confirm <code>pg_dump --version</code> in the terminal used for PharmaDev. In Windows, start a fresh terminal after editing PATH.</li>
        <li>Set <code>PHARMADEV_BACKUP_DATABASE_URL</code> to the direct connection for the same Neon branch and database as <code>DATABASE_URL</code>. The direct hostname omits <code>-pooler</code>.</li>
        <li>Download a backup in <Link href="/superAdmin/help" className="text-primary underline">Database tools</Link> when the local maintenance key is configured, or run the terminal backup command below. Keep the archive private and use <code>pg_restore --list</code> to check its contents. Test any restore on a separate branch.</li>
        <li>Before resetting, confirm the target branch, take a backup, and save any module settings you want to reapply. Reset deletes the distributor, accounts, sessions, and operational data while retaining the schema. Afterward, run the basic admin seed, create a new admin account, and register the distributor again.</li>
      </ol>
    </section>
    <CodePanel title="Download a backup to this computer" description="The archive is written to the backups directory. If the app cannot find pg_dump, run this command in a fresh terminal with the PostgreSQL bin directory on PATH." code="node --env-file=.env.local scripts/client-backup.mjs"/>
    <section className="space-y-3 rounded-xl border bg-card p-5">
      <h2 className="font-semibold">Load QA fixtures</h2>
      <p className="text-sm">Use a disposable database or branch. Register <strong>PharmaDev QA</strong> in PKR with deployment code <code>primary-distributor</code>. In <Link href="/superAdmin/qa-data" className="text-primary underline">QA Data</Link>, copy and run the warehouse, medicine, basic operating data, and supplier company profile seeds in that order. If a seed rejects the workspace, check the name, code, currency and branch before retrying.</p>
    </section>
  </main>;
}
