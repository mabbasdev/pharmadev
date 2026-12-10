import type { Metadata } from "next";
import Link from "next/link";
import { ChevronDown, Pill, SlidersHorizontal, Settings2, ShieldCheck, Store } from "lucide-react";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { readAdminGate, currentAdmin } from "@/lib/auth/access";
import PasswordLogin from "@/components/layout/PasswordLogin";
import { SignOutButton } from "@/components/layout/SignOutButton";
import ClientAccessPanel from "./client-access-panel";
import { readClientAccess } from "./client-access-data";
import { featureGroups, featurePolicy, featureState } from "@/lib/features/definitions";
import { readFeatureSettings } from "@/lib/features/settings";
import DistributorSettings from "./distributor-settings";
import CurrencySettings from "./currency-settings";
import FeatureToggle from "./feature-toggle";
import ThemeToggle from "./theme-toggle";

export const metadata: Metadata = {
  title: "Super Admin",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

const sections = [
  { id:"operations", label:"Business operations", icon:Store, paths:["/inventory","/sales","/purchases","/customers","/prescriptions","/finance","/reports"] },
  { id:"access", label:"Staff and access", icon:ShieldCheck, paths:["/staff","/auth"] },
  { id:"workspace", label:"Workspace tools", icon:Settings2, paths:["/settings","/notifications","/help"] },
];

export default async function SuperAdminPage({ searchParams }: { searchParams: Promise<{ reset?: string }> }) {
  if (!readAdminGate(await headers())) notFound();
  const { reset } = await searchParams;
  const admin = await currentAdmin();
  if (!admin || typeof reset === "string") {
    return <main className="grid min-h-screen place-items-center p-5"><PasswordLogin admin token={typeof reset === "string" ? reset : ""}/></main>;
  }
  const clientAccess = await readClientAccess();

  const dashboard = await readFeatureSettings().catch(() => null);

  return (
    <div className="min-h-screen bg-soft-bg md:grid md:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="bg-sidebar p-4 text-sidebar-foreground md:min-h-screen">
        <div className="mb-4 flex items-center gap-3 md:mb-8">
          <div className="flex size-9 items-center justify-center rounded-lg bg-accent text-accent-foreground"><Pill className="size-5" /></div>
          <div><p className="font-bold text-white">PharmaDev</p><p className="text-xs">Super Admin</p></div>
        </div>
        <nav aria-label="Super Admin" className="grid gap-1">
          {sections.map(({id,label,icon:Icon})=><Link key={id} href={`/superAdmin#${id}`}
            className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-white hover:bg-white/10"><Icon className="size-4"/>{label}</Link>)}
          <Link href="/superAdmin#configuration" className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-white hover:bg-white/10">
            <SlidersHorizontal className="size-4"/>Configuration
          </Link>
          <Link href="/superAdmin#client-access" className="rounded-lg px-3 py-2.5 text-sm font-medium text-white hover:bg-white/10">Client access</Link>
          <Link href="/superAdmin/getting-started" className="rounded-lg px-3 py-2.5 text-sm font-medium text-white hover:bg-white/10">Getting Started</Link>
          <Link href="/superAdmin/help" className="rounded-lg px-3 py-2.5 text-sm font-medium text-white hover:bg-white/10">Database tools</Link>
          <Link href="/superAdmin/qa-data" className="rounded-lg px-3 py-2.5 text-sm font-medium text-white hover:bg-white/10">QA Data</Link>
        </nav>
      </aside>

      <main className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 text-foreground sm:px-8 sm:py-8">
        <header className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Super Admin</h1>
            {dashboard && <p className="mt-1 text-sm text-muted-foreground">Settings for {dashboard.distributorName}</p>}
          </div>
          <div className="flex items-center gap-3"><ThemeToggle /><SignOutButton admin/></div>
        </header>
        <section id="configuration" aria-label="Configuration" className="space-y-4"><DistributorSettings name={dashboard?.distributorName}/>{dashboard && <CurrencySettings currency={dashboard.currency}/>}</section>
        <ClientAccessPanel data={clientAccess}/>
        {dashboard ? (
          <section aria-label="Module access" className="space-y-3">
            <p className="text-sm leading-relaxed text-muted-foreground">Hide removes a feature from navigation and blocks its URL. Disable leaves the entry visible and directs users to their administrator. Module settings apply to their subfeatures.</p>
            {sections.map(({id,label,paths})=><section key={id} id={id} className="space-y-3">
              <h2 className="pt-2 text-lg font-bold">{label}</h2>
              {featureGroups.filter(({feature})=>paths.includes(feature.path??"") || (id==="workspace"&&!sections.some(section=>section.paths.includes(feature.path??"")))).map(({ feature, children }) => (
              <article key={feature.key} className="rounded-xl border border-border bg-card">
                <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
                  <h3 className="font-semibold">{feature.label}</h3>
                  <FeatureToggle featureKey={feature.key} label={feature.label} policy={featurePolicy(feature.key, dashboard.policies)}
                    state={featureState(feature.key, dashboard.policies)} />
                </div>
                {children.length > 0 && (
                  <details className="group border-t border-border">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 py-2 text-sm font-medium text-primary hover:bg-muted/50 sm:px-5">
                      Subfeatures <ChevronDown aria-hidden className="size-4 transition-transform group-open:rotate-180" />
                    </summary>
                    <ul className="divide-y divide-border border-t border-border">
                      {children.map((child) => (
                        <li key={child.key} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
                          <div><h4 className="text-sm font-medium">{child.label}</h4>
                            {child.description && <p className="mt-0.5 text-xs text-muted-foreground">{child.description}</p>}</div>
                          <FeatureToggle featureKey={child.key} label={child.label} policy={featurePolicy(child.key, dashboard.policies)}
                            state={featureState(child.key, dashboard.policies)} />
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </article>
              ))}
            </section>)}
          </section>
        ) : (
          <p role="alert" className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
            Could not load feature settings. Check the configured distributor and database connection, and apply migration 007 if it is still pending.
          </p>
        )}
      </main>
    </div>
  );
}
