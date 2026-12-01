import type { Metadata } from "next";
import Link from "next/link";
import { Pill, SlidersHorizontal } from "lucide-react";
import { notFound } from "next/navigation";
import { catalogEnabled } from "@/lib/inventory/catalog";
import { features, type FeatureKey } from "@/lib/features/definitions";
import { readFeatureSettings } from "@/lib/features/settings";
import FeatureToggle from "./feature-toggle";
import ThemeToggle from "./theme-toggle";

export const metadata: Metadata = {
  title: "Feature Manager",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function SuperAdminPage() {
  if (!catalogEnabled()) notFound();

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
        {dashboard ? (
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {(Object.keys(features) as FeatureKey[]).map((key) => (
              <li key={key} className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                <div>
                  <h2 id={`${key}-label`} className="text-sm font-semibold">{features[key].label}</h2>
                  <p id={`${key}-description`} className="mt-1 text-sm text-muted-foreground">{features[key].description}</p>
                </div>
                <FeatureToggle featureKey={key} enabled={dashboard.settings[key]} />
              </li>
            ))}
          </ul>
        ) : (
          <p role="alert" className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
            Could not load feature settings. Check the configured distributor and database connection, and apply migration 002 if it is still pending.
          </p>
        )}
      </main>
    </div>
  );
}
