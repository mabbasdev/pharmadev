"use server";
import { exceedsUploadBudget, uploadBudgetHint } from "@/lib/media/upload-budget";
import { requireStaff } from "@/lib/auth/access";

import { randomUUID } from "node:crypto";
import { discardUploads, currentDistributorId, ImageUploadError, uploadImage, validateImage } from "@/lib/media/imagekit";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { developmentConnection, workspaceConfigured } from "@/lib/db/development";
import { readCatalogFeatures } from "@/lib/features/settings";

const money = z.string().trim().regex(/^\d{1,10}(\.\d{1,4})?$/, "Enter a valid nonnegative price with up to four decimal places.");
const medicineInput = z.object({
  id: z.union([z.uuid(), z.literal("")]),
  name: z.string().trim().min(1).max(160),
  genericName: z.string().trim().min(1).max(160),
  formula: z.string().trim().max(500),
  sku: z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9._-]{0,63}$/),
  barcode: z.string().trim().regex(/^\d{0,32}$/),
  categoryId: z.uuid(),
  supplierId: z.union([z.uuid(),z.literal("none")]).optional().default("none"),
  unitId: z.uuid(),
  medicineType: z.string().regex(/^[a-z]+$/).max(32),
  sellingPrice: money,
  warrantyPrice: z.union([money,z.literal("")]).optional().default(""),
  status: z.enum(["active", "inactive"]),
  requiresPrescription: z.enum(["yes", "no"]),
});
const costInput = z.object({
  medicineId: z.uuid(),
  supplierId: z.uuid(),
  amount: money,
  updateReference: z.literal("on").optional(),
});

function databaseError(error: unknown) {
  if (typeof error === "object" && error && "constraint" in error && error.constraint === "lot_warranty_price_range")
    return "An existing lot has a lower regular price. Keep existing warranty prices or edit that lot first.";
  const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
  if (code === "23505") return "This SKU or barcode is already in use.";
  if (code === "23503") return "A selected category, unit, medicine type or supplier is unavailable.";
  return "Could not save to the catalog. Check your development database configuration.";
}

export async function saveMedicine(form: FormData) {
  await requireStaff();
  if (!workspaceConfigured()) return "The development catalog is disabled.";
  if (exceedsUploadBudget(form)) return uploadBudgetHint;
  const result = medicineInput.safeParse(Object.fromEntries(form));
  if (!result.success) return "Check the required fields, SKU, barcode and selling price.";
  const m = result.data;
  if(m.warrantyPrice && (Number(m.warrantyPrice)<=0 || Number(m.warrantyPrice)>=Number(m.sellingPrice)))
    return "Warranty price must be positive and below the regular price.";
  const warrantyPrice=m.warrantyPrice||null;
  const id = m.id || randomUUID();
  const uploads: { slot: number; fileId: string; url: string }[] = [];
  let committing = false;

  try {
    const settings = await readCatalogFeatures();
    if (!settings.medicine_catalog) return "The Medicines catalog is disabled for this distributor.";
    const { sql, distributor } = developmentConnection();
    if (m.id) {
      const [existing] = await sql`SELECT c.purchase_price,
        c.purchase_price IS NULL OR ${warrantyPrice}::numeric > c.purchase_price AS above_reference_cost
        FROM medicines m JOIN distributors d ON d.id = m.distributor_id
        LEFT JOIN medicine_catalog c ON c.id=m.id AND c.distributor_id=m.distributor_id
        WHERE m.id = ${id} AND d.code = ${distributor} AND m.archived_at IS NULL`;
      if (!existing) return "This medicine could not be found.";
      if (warrantyPrice && !existing.above_reference_cost) return "Warranty price must be above the current reference purchase cost.";
    }

    const slots = [1, 2, 3, 4, 5];
    if (!settings.medicine_images && slots.some((slot) => {
      const file = form.get(`image-${slot}`);
      return (file instanceof File && file.size > 0) || form.get(`remove-image-${slot}`) === "on";
    })) return "Contact your administrator for access to medicine images.";
    const changes = await Promise.all(slots.map(async (slot) => {
      const file = form.get(`image-${slot}`);
      return {
        slot,
        remove: form.get(`remove-image-${slot}`) === "on",
        replacement: file instanceof File && file.size ? { file, extension: await validateImage(file) } : null,
      };
    }));
    const replacements = changes.filter(({ replacement }) => replacement !== null);
    if (replacements.length) {
      const distributorId = await currentDistributorId();
      const results = await Promise.allSettled(replacements.map(async ({ slot, replacement }) => {
        if (!replacement) return;
        const folder = `/pharmadev/distributors/${distributorId}/medicines/${id}/${slot === 1 ? "primary" : `secondary/${slot - 1}`}`;
        const asset = await uploadImage(replacement.file, replacement.extension, folder);
        uploads.push({ slot, ...asset });
      }));
      const failure = results.find((item) => item.status === "rejected");
      if (failure) throw failure.reason;
    }

    const save = m.id
      ? sql`
          UPDATE medicines m SET medicine_type_code = ${m.medicineType}, sku = ${m.sku}, name = ${m.name}, generic_name = ${m.genericName},
            formula = ${m.formula || null}, barcode = ${m.barcode || null}, category_id = ${m.categoryId},
            preferred_supplier_id = ${m.supplierId==="none"?null:m.supplierId}, base_unit_id = ${m.unitId}, selling_price = ${m.sellingPrice}, warranty_price = ${warrantyPrice},
            status = ${m.status}, requires_prescription = ${m.requiresPrescription === "yes"}, updated_at = now()
          FROM distributors d WHERE m.id = ${id} AND d.id = m.distributor_id AND d.code = ${distributor}
            AND m.archived_at IS NULL
          RETURNING m.id
        `
      : sql`
          INSERT INTO medicines (id, distributor_id, sku, name, generic_name, formula, barcode, category_id,
                                 preferred_supplier_id, base_unit_id, selling_price, warranty_price, status, requires_prescription, medicine_type_code)
          SELECT ${id}, d.id, ${m.sku}, ${m.name}, ${m.genericName}, ${m.formula || null}, ${m.barcode || null},
                 ${m.categoryId}, ${m.supplierId==="none"?null:m.supplierId}, ${m.unitId}, ${m.sellingPrice}, ${warrantyPrice}, ${m.status},
                 ${m.requiresPrescription === "yes"}, ${m.medicineType}
          FROM distributors d WHERE d.code = ${distributor}
          RETURNING id
        `;
    const removals = changes.filter(({ remove, replacement }) => remove && !replacement).map(({ slot }) => slot);

    committing = true;
    const [, rows] = await sql.transaction([
      sql`SELECT id FROM distributors WHERE code=${distributor} FOR UPDATE`,
      save,
      ...(m.id && form.get("updateExistingLotWarranty")==="on" ? [sql`
        UPDATE inventory_batches b SET warranty_price=m.warranty_price,updated_at=clock_timestamp()
        FROM medicines m JOIN distributors d ON d.id=m.distributor_id
        WHERE d.code=${distributor} AND m.id=${id} AND m.archived_at IS NULL
          AND (b.distributor_id,b.medicine_id)=(m.distributor_id,m.id)
          AND NOT b.unbatched AND b.warranty_price IS DISTINCT FROM m.warranty_price
      `] : []),
      ...(removals.length ? [sql`
        DELETE FROM medicine_images i USING medicines m, distributors d
        WHERE m.id = ${id} AND m.distributor_id = d.id AND d.code = ${distributor} AND m.archived_at IS NULL
          AND i.distributor_id = d.id AND i.medicine_id = m.id AND i.slot = ANY(${removals}::smallint[])
      `] : []),
      ...(uploads.length ? [sql`
        INSERT INTO medicine_images (distributor_id, medicine_id, slot, imagekit_file_id, url)
        SELECT d.id, m.id, a.slot, a."fileId", a.url FROM medicines m
        JOIN distributors d ON d.id = m.distributor_id
        CROSS JOIN jsonb_to_recordset(${JSON.stringify(uploads)}::jsonb) AS a(slot smallint, "fileId" text, url text)
        WHERE m.id = ${id} AND d.code = ${distributor} AND m.archived_at IS NULL
        ON CONFLICT (distributor_id, medicine_id, slot) DO UPDATE
          SET imagekit_file_id = EXCLUDED.imagekit_file_id, url = EXCLUDED.url
      `] : []),
    ]);
    if (!rows.length) {
      await discardUploads(uploads.map(({ fileId }) => fileId));
      return "The distributor or medicine could not be found.";
    }
    revalidatePath("/inventory/medicines");
    revalidatePath("/inventory/stock");
    revalidatePath("/inventory/batches");
    revalidatePath("/inventory/expiry", "layout");
    revalidatePath("/sales/pos");
    revalidatePath("/dashboard");
    revalidatePath("/inventory/medicine-history", "layout");
    revalidatePath(`/inventory/medicines/${id}`);
    revalidatePath(`/inventory/medicines/${id}/edit`);
    return { id };
  } catch (error) {
    // Only discard files when the write was skipped or PostgreSQL rejected it.
    if (!committing || (typeof error === "object" && error !== null && "code" in error && typeof error.code === "string" && /^[0-9A-Z]{5}$/.test(error.code) && !error.code.startsWith("08"))) {
      await discardUploads(uploads.map(({ fileId }) => fileId));
    }
    return error instanceof ImageUploadError ? error.message : databaseError(error);
  }
}

export async function deleteMedicine(id: string) {
  await requireStaff();
  if (!workspaceConfigured() || !z.uuid().safeParse(id).success) return "The medicine is unavailable.";
  try {
    const settings = await readCatalogFeatures();
    if (!settings.medicine_catalog) return "The Medicines catalog is disabled for this distributor.";
    const { sql, distributor } = developmentConnection();
    const rows = await sql`
      UPDATE medicines m SET archived_at = now()
      FROM distributors d WHERE m.id = ${id} AND m.distributor_id = d.id
        AND d.code = ${distributor} AND m.archived_at IS NULL
      RETURNING m.id
    `;
    if (!rows.length) return "The medicine could not be found.";
    revalidatePath("/inventory/medicines");
    revalidatePath("/inventory/stock");
    revalidatePath("/sales/pos");
    revalidatePath("/dashboard");
    revalidatePath("/inventory/medicine-history", "layout");
    revalidatePath(`/inventory/medicines/${id}`);
    revalidatePath(`/inventory/medicines/${id}/edit`);
    return null;
  } catch (error) {
    return databaseError(error);
  }
}

export async function recordPurchaseCost(form: FormData) {
  await requireStaff();
  if (!workspaceConfigured()) return "The development catalog is disabled.";
  const result = costInput.safeParse(Object.fromEntries(form));
  if (!result.success) return "Select a supplier and enter a valid unit cost.";
  const { medicineId, supplierId, amount, updateReference } = result.data;

  try {
    const settings = await readCatalogFeatures();
    if (!settings.medicine_catalog) return "The Medicines catalog is disabled for this distributor.";
    const { sql, distributor } = developmentConnection();
    const rows = await sql`
      INSERT INTO medicine_purchase_costs (distributor_id, medicine_id, supplier_id, amount, updates_reference)
      SELECT m.distributor_id, m.id, ${supplierId}, ${amount}, ${updateReference === "on"}
      FROM medicines m JOIN distributors d ON d.id = m.distributor_id
      WHERE d.code = ${distributor} AND m.id = ${medicineId} AND m.archived_at IS NULL
      RETURNING id
    `;
    if (!rows.length) return "This medicine could not be found.";
    revalidatePath("/inventory/medicines");
    revalidatePath("/inventory/medicine-history", "layout");
    revalidatePath(`/inventory/medicines/${medicineId}`);
    return null;
  } catch (error) {
    return databaseError(error);
  }
}
