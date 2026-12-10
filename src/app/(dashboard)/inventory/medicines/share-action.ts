"use server";
import { requireStaff } from "@/lib/auth/access";

import { publicMedicineColumns } from "@/lib/inventory/catalog-selection";
import { catalogShareUrl } from "@/lib/inventory/catalog-share";
import { catalogViewAvailable, catalogViewSchema } from "@/lib/inventory/catalog-view-server";

export async function createMedicineShare(raw: unknown) {
  await requireStaff();
  const parsed = catalogViewSchema.safeParse(raw);
  if (!parsed.success) return { error: "Choose valid medicine filters and columns." };
  if (!await catalogViewAvailable()) return { error: "The Medicines catalog is unavailable." };

  const url = catalogShareUrl({ ...parsed.data, columns: publicMedicineColumns(parsed.data.columns) });
  return url ? { url } : { error: "Configure APP_PUBLIC_URL and DOCUMENT_SHARE_SECRET to create a read-only link." };
}
