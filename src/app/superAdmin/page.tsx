import type { Metadata } from "next";
import Link from "next/link";
import { ChevronDown, Pill, SlidersHorizontal } from "lucide-react";
import { notFound } from "next/navigation";
import { isDevelopment } from "@/lib/db/development";
import { featureGroups, featurePolicy, featureState } from "@/lib/features/definitions";
import { readFeatureSettings } from "@/lib/features/settings";
import CurrencySettings from "./currency-settings";
import FeatureToggle from "./feature-toggle";
import ThemeToggle from "./theme-toggle";

export const metadata: Metadata = {
  title: "Feature Manager",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function SuperAdminPage() {
  if (!isDevelopment()) notFound();

  const dashboard = await readFeatureSettings().catch(() => null);

  return (
    <div className="min-h-screen bg-soft-bg md:grid md:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="bg-sidebar p-4 text-sidebar-foreground md:min-h-screen">
        <div className="mb-4 flex items-center gap-3 md:mb-8">
          <div className="flex size-9 items-center justify-center rounded-lg bg-accent text-accent-foreground"><Pill className="size-5" /></div>
          <div><p className="font-bold text-white">PharmaDev</p><p className="text-xs">Super Admin</p></div>
        </div>
        <nav aria-label="Super Admin">
          <Link href="/superAdmin" aria-current="page" className="flex items-center gap-3 rounded-lg bg-white/10 px-3 py-2.5 text-sm font-medium text-white">
            <SlidersHorizontal className="size-4" /> Feature Manager
          </Link>
        </nav>
      </aside>

      <main className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 text-foreground sm:px-8 sm:py-8">
        <header className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Feature Manager</h1>
            {dashboard && <p className="mt-1 text-sm text-muted-foreground">Settings for {dashboard.distributorName}</p>}
          </div>
          <ThemeToggle />
        </header>
        {dashboard && <CurrencySettings currency={dashboard.currency} />}
        {dashboard ? (
          <section aria-label="Module access" className="space-y-3">
            <p className="text-sm leading-relaxed text-muted-foreground">Hide removes a feature from navigation and blocks its URL. Disable leaves the entry visible and directs users to their administrator. Module settings apply to their subfeatures.</p>
            {featureGroups.map(({ feature, children }) => (
              <article key={feature.key} className="rounded-xl border border-border bg-card">
                <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
                  <h2 className="font-semibold">{feature.label}</h2>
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
                          <div><h3 className="text-sm font-medium">{child.label}</h3>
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
