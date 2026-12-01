import "server-only";

import { catalogConnection } from "@/lib/inventory/catalog";
import type { FeatureKey } from "./definitions";

function defaults(): Record<FeatureKey, boolean> {
  return { medicine_images: process.env.PHARMADEV_MEDICINE_IMAGES === "true" };
}

export async function readFeatureSettings() {
  const { sql, distributor } = catalogConnection();
  const rows = await sql`
    SELECT d.name AS distributor_name, f.feature_key, f.enabled
    FROM distributors d
    LEFT JOIN distributor_feature_flags f ON f.distributor_id = d.id
    WHERE d.code = ${distributor}
  `;

  if (!rows.length) throw new Error("Development distributor not found.");
  const settings = defaults();
  for (const row of rows) {
    if (Object.hasOwn(settings, row.feature_key)) {
      settings[row.feature_key as FeatureKey] = row.enabled;
    }
  }
  return { distributorName: rows[0].distributor_name as string, settings };
}

export async function medicineImagesEnabled() {
  try {
    const { settings } = await readFeatureSettings();
    return settings.medicine_images;
  } catch (error) {
    // Keep the catalog usable on branches that have only applied the first migration.
    if (typeof error === "object" && error !== null && "code" in error && error.code === "42P01") {
      return defaults().medicine_images;
    }
    throw error;
  }
}

export async function writeFeatureSetting(key: FeatureKey, enabled: boolean) {
  const { sql, distributor } = catalogConnection();
  const [setting] = await sql`
    INSERT INTO distributor_feature_flags (distributor_id, feature_key, enabled)
    SELECT id, ${key}, ${enabled} FROM distributors WHERE code = ${distributor}
    ON CONFLICT (distributor_id, feature_key)
    DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = now()
    RETURNING enabled
  `;
  if (!setting) throw new Error("Development distributor not found.");
}
