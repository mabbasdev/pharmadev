import { notFound } from "next/navigation";
import { workspaceConfigured } from "@/lib/db/development";
import { readCatalogFeatures } from "@/lib/features/settings";
import { readCatalog } from "@/lib/inventory/catalog";
import { readWarehouseStock } from "@/lib/inventory/warehouse-stock";
import { readCatalogColumns } from "@/lib/inventory/catalog-preferences";
import { defaultStockHiddenColumns } from "@/lib/inventory/catalog-columns";
import MedicinesCatalog from "../medicines/medicines-catalog";

export const dynamic = "force-dynamic";

export default async function StockPage() {
  if (!workspaceConfigured()) notFound();

  const flags = await readCatalogFeatures();
  if (!flags.stock_management) notFound();

  const [catalog, stockEditor, savedHiddenColumns] = await Promise.all([
    readCatalog(), readWarehouseStock(true), readCatalogColumns("stock").catch(() => defaultStockHiddenColumns),
  ]);
  return <MedicinesCatalog {...catalog} imagesEnabled={flags.medicine_images} savedHiddenColumns={savedHiddenColumns} stockEditor={stockEditor} />;
}
