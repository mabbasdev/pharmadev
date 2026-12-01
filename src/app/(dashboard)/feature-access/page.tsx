import { notFound } from "next/navigation";
import { LockKeyhole } from "lucide-react";
import { findFeature, featureState } from "@/lib/features/definitions";
import { readProjectSettings } from "@/lib/features/settings";
import { Button } from "@/components/ui/button";
import Link from "@/components/ui/feature-link";

export const dynamic = "force-dynamic";

export default async function FeatureAccessPage({ searchParams }: {
  searchParams: Promise<{ feature?: string }>;
}) {
  const feature = findFeature((await searchParams).feature);
  const project = await readProjectSettings();
  if (!feature || featureState(feature.key, project?.policies ?? {}) !== "disabled") notFound();

  return (
    <section className="mx-auto mt-10 max-w-lg space-y-4 rounded-2xl border border-border bg-card p-6 sm:p-8">
      <span className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary"><LockKeyhole aria-hidden className="size-5" /></span>
      <h1 className="text-2xl font-bold">{feature.label} is disabled</h1>
      <p className="text-muted-foreground">Contact your administrator to request access to this feature.</p>
      <Button asChild variant="outline"><Link href="/dashboard">Back to Dashboard</Link></Button>
    </section>
  );
}
