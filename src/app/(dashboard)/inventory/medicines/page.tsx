import { readCatalogFeatures } from "@/lib/features/settings";
import { workspaceConfigured } from "@/lib/db/development";
import { defaultHiddenColumns } from "@/lib/inventory/catalog-columns";
import { readCatalogColumns } from "@/lib/inventory/catalog-preferences";
import { readCatalog } from "@/lib/inventory/catalog";
import MedicinesCatalog from "./medicines-catalog";

export const dynamic = "force-dynamic";

function CatalogNotice({ children }: { children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-bold text-foreground">Medicines</h1>
      <p className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">{children}</p>
    </section>
  );
}

export default async function MedicinesPage() {
  if (!workspaceConfigured()) {
    return <CatalogNotice>The database-backed catalog is available in the local development workspace.</CatalogNotice>;
  }

  const settings = await readCatalogFeatures().catch(() => null);
  if (!settings) {
    return <CatalogNotice>Could not load feature settings. Check the database connection and migrations.</CatalogNotice>;
  }
  if (!settings.medicine_catalog) {
    return <CatalogNotice>The Medicines catalog is disabled for this distributor.</CatalogNotice>;
  }

  const [catalog, savedHiddenColumns] = await Promise.all([
    readCatalog().catch(() => null),
    readCatalogColumns().catch(() => defaultHiddenColumns),
  ]);
  if (!catalog) {
    return <CatalogNotice>Could not load the catalog. Check the database connection and migration.</CatalogNotice>;
  }
  return <MedicinesCatalog {...catalog} imagesEnabled={settings.medicine_images} savedHiddenColumns={savedHiddenColumns} />;
}
