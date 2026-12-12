import "server-only";

import { cache } from "react";
import { developmentConnection, workspaceConfigured } from "@/lib/db/development";
import { featureState, findFeature, type FeaturePolicies } from "./definitions";

export const readFeatureSettings = cache(async () => {
  const { sql, distributor } = developmentConnection();
  const rows = await sql`
    SELECT d.name AS distributor_name, d.currency, f.feature_key, f.enabled, f.hidden
    FROM distributors d
    LEFT JOIN distributor_feature_flags f ON f.distributor_id = d.id
    WHERE d.code = ${distributor}
  `;

  if (!rows.length) throw new Error("Development distributor not found.");
  const policies: FeaturePolicies = {};
  for (const row of rows) {
    const feature = findFeature(row.feature_key);
    if (feature) policies[feature.key] = { enabled: row.enabled, hidden: row.hidden };
  }
  return { distributorName: rows[0].distributor_name as string, currency: rows[0].currency as string, policies };
});

export const readProjectSettings = cache(async () => {
  if (!workspaceConfigured() || !process.env.DATABASE_URL) return null;
  return readFeatureSettings();
});

export async function readCatalogFeatures() {
  const { policies } = await readFeatureSettings();
  return {
    medicine_catalog: featureState("medicine_catalog", policies) === "available",
    medicine_history: featureState("medicine_history", policies) === "available",
    medicine_images: featureState("medicine_images", policies) === "available",
    stock_management: featureState("stock_management", policies) === "available",
  };
}

export async function writeFeatureSetting(key: string, field: "hidden" | "enabled", value: boolean) {
  const { sql, distributor } = developmentConnection();
  const feature = findFeature(key);
  if (!feature) throw new Error("Unknown workspace feature.");
  const initial = feature.initial ?? { enabled: true, hidden: false };
  const [setting] = await sql`
    INSERT INTO distributor_feature_flags (distributor_id, feature_key, enabled, hidden)
    SELECT id, ${key}, ${field === "enabled" ? value : initial.enabled}, ${field === "hidden" ? value : initial.hidden}
    FROM distributors WHERE code = ${distributor}
    ON CONFLICT (distributor_id, feature_key)
    DO UPDATE SET enabled = CASE WHEN ${field}::text = 'enabled' THEN EXCLUDED.enabled ELSE distributor_feature_flags.enabled END,
                  hidden = CASE WHEN ${field}::text = 'hidden' THEN EXCLUDED.hidden ELSE distributor_feature_flags.hidden END,
                  updated_at = now()
    RETURNING enabled
  `;
  if (!setting) throw new Error("Development distributor not found.");
}
