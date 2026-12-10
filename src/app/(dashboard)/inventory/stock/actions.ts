"use server";
import { requireStaff } from "@/lib/auth/access";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { developmentConnection, workspaceConfigured } from "@/lib/db/development";
import { readCatalogFeatures } from "@/lib/features/settings";

const count = z.number().int().min(0).max(2147483647);
const status = z.enum(["active", "inactive"]);
const request = z.object({
  medicineId: z.uuid(),
  warehouseId: z.uuid(),
  previous: z.object({ quantity: count, threshold: count, status }),
  threshold: count,
  status,
});

export async function saveStockLevels(raw: unknown) {
  await requireStaff();
  if (!workspaceConfigured()) return "Stock management is unavailable.";
  const parsed = request.safeParse(raw);
  if (!parsed.success) return "Select a warehouse and enter a valid whole-number threshold.";

  const { medicineId, warehouseId, previous, threshold, status } = parsed.data;
  try {
    const flags = await readCatalogFeatures();
    if (!flags.stock_management) return "Stock Levels management is disabled.";
    const { sql, distributor } = developmentConnection();
    const [row] = await sql`
      SELECT manage_medicine_stock(${distributor}, ${medicineId}, ${warehouseId},
        ${previous.quantity}, ${previous.threshold}, ${previous.status}, ${previous.quantity}, ${threshold}, ${status}) AS result
    `;
    if (row?.result === "conflict") return "This medicine changed while you were editing. Close and reopen the editor to load the latest values.";
    if (row?.result === "disabled") return "Stock Levels management is disabled.";
    if (row?.result !== "saved") return "This medicine or warehouse is unavailable.";
  } catch {
    return "Could not save the stock settings. Check the database connection.";
  }

  revalidatePath("/inventory/stock");
  revalidatePath("/inventory/medicines");
  revalidatePath(`/inventory/medicines/${medicineId}`);
  revalidatePath(`/inventory/medicines/${medicineId}/edit`);
  revalidatePath("/inventory/medicine-history", "layout");
  revalidatePath("/inventory/barcodes");
  revalidatePath("/sales/pos");
  revalidatePath("/dashboard");
  return null;
}
