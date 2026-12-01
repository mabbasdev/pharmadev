import { medicineImagesEnabled } from "@/lib/features/settings";
import { catalogEnabled, readCatalog } from "@/lib/inventory/catalog";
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
  if (!catalogEnabled()) {
    return <CatalogNotice>The database-backed catalog is available in the local development workspace.</CatalogNotice>;
  }

  const catalog = await readCatalog().catch(() => null);
  if (!catalog) {
    return <CatalogNotice>Could not load the catalog. Check the database connection, migration and development distributor settings.</CatalogNotice>;
  }
  const imagesEnabled = await medicineImagesEnabled().catch(() => false);
  return <MedicinesCatalog {...catalog} imagesEnabled={imagesEnabled} />;
}
