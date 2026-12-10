"use server";
import { requireStaff } from "@/lib/auth/access";

import { revalidatePath } from "next/cache";
import { workspaceConfigured } from "@/lib/db/development";
import { readCatalogFeatures } from "@/lib/features/settings";
import { catalogColumns, type CatalogView, type CatalogColumnKey } from "@/lib/inventory/catalog-columns";
import { writeCatalogColumns } from "@/lib/inventory/catalog-preferences";

export async function saveCatalogColumns(view: CatalogView, hiddenColumns: unknown) {
  await requireStaff();
  if (!workspaceConfigured()) return "Column preferences are unavailable.";
  if (view !== "medicines" && view !== "stock") return "Invalid inventory view.";
  const allowed = catalogColumns(view);
  if (!Array.isArray(hiddenColumns) || hiddenColumns.length > allowed.length ||
    !hiddenColumns.every((key): key is CatalogColumnKey => allowed.some((column) => column.key === key))) {
    return "Invalid column preferences.";
  }

  try {
    const flags = await readCatalogFeatures();
    if (!(view === "stock" ? flags.stock_management : flags.medicine_catalog)) return "Contact your administrator for access.";
    await writeCatalogColumns([...new Set(hiddenColumns)], view);
  } catch {
    return "Could not save column preferences. Check your database connection.";
  }
  revalidatePath(`/inventory/${view}`);
  return null;
}
