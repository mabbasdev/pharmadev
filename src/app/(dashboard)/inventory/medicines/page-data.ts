import "server-only";

import { notFound } from "next/navigation";
import { z } from "zod";
import { workspaceConfigured } from "@/lib/db/development";
import { readCatalogFeatures } from "@/lib/features/settings";
import { readCatalog, readMedicineImages } from "@/lib/inventory/catalog";

export async function loadMedicinePage(id?: string) {
  if (!workspaceConfigured() || (id !== undefined && !z.uuid().safeParse(id).success)) notFound();
  const settings = await readCatalogFeatures();
  if (!settings.medicine_catalog) notFound();
  const [catalog, images] = await Promise.all([
    readCatalog(id),
    id && settings.medicine_images ? readMedicineImages(id) : [],
  ]);
  if (id && !catalog.medicines.length) notFound();

  return { ...catalog, medicine: id ? catalog.medicines[0] : undefined, images, imagesEnabled: settings.medicine_images };
}
