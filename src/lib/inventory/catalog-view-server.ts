import "server-only";

import { z } from "zod";
import { workspaceConfigured } from "@/lib/db/development";
import { readCatalogFeatures } from "@/lib/features/settings";
import { catalogColumns } from "./catalog-columns";
import { allCatalogOptions } from "./catalog-selection";

const scope = z.union([z.literal(allCatalogOptions), z.uuid()]);
const keys = catalogColumns("medicines").map(column => column.key);
export const catalogViewSchema = z.object({
  q: z.string().max(160),
  category: scope,
  brand: scope,
  stock: z.enum(["all", "in-stock", "low-stock", "out-of-stock", "unrecorded"]),
  columns: z.array(z.enum(keys)).max(keys.length),
});

export type CatalogViewRequest = z.infer<typeof catalogViewSchema>;

export async function catalogViewAvailable() {
  return workspaceConfigured() && (await readCatalogFeatures()).medicine_catalog;
}
