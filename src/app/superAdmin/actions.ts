"use server";

import { requireAdmin } from "@/lib/auth/access";
import { revalidatePath } from "next/cache";
import { developmentConnection } from "@/lib/db/development";
import { findFeature } from "@/lib/features/definitions";
import { currencies } from "@/lib/settings/currencies";
import { writeFeatureSetting } from "@/lib/features/settings";

export async function setFeaturePolicy(key: unknown, field: unknown, value: unknown) {
  await requireAdmin();
  const feature = findFeature(key);
  if (!feature || (field !== "hidden" && field !== "enabled") || typeof value !== "boolean") {
    return "This setting could not be changed.";
  }

  try {
    await writeFeatureSetting(feature.key, field, value);
  } catch {
    return "Could not save the feature setting. Check your database connection and try again.";
  }

  revalidatePath("/superAdmin");
  revalidatePath("/", "layout");
  return null;
}

export async function setProjectCurrency(currency: string) {
  await requireAdmin();
  if (!currencies.some((code) => code === currency)) return "Choose a supported currency.";
  try {
    const { sql, distributor } = developmentConnection();
    const rows = await sql`UPDATE distributors SET currency = ${currency} WHERE code = ${distributor} RETURNING code`;
    if (!rows.length) return "The distributor could not be found.";
  } catch (error) {
    if (typeof error === "object" && error && "code" in error && error.code === "P0001") return "Currency is locked after the first inventory posting.";
    return "Could not save the currency.";
  }
  revalidatePath("/", "layout");
  return null;
}

export async function setDistributorName(input: string) {
  await requireAdmin();
  const name = typeof input === "string" ? input.trim() : "";
  if (!name || name.length > 160 || /[\x00-\x1f]/.test(name)) return "Enter a distributor name up to 160 characters.";
  const { sql, distributor } = developmentConnection();
  try {
    const rows = await sql`WITH previous AS (
        SELECT id,name FROM distributors WHERE code=${distributor} FOR UPDATE
      ), renamed AS (
        UPDATE distributors d SET name=${name} FROM previous p WHERE d.id=p.id RETURNING d.id,p.name AS old_name
      ), branding AS (
        UPDATE invoice_settings i SET appearance=jsonb_set(i.appearance,'{merchant}',to_jsonb(${name}::text))
        FROM renamed r WHERE i.distributor_id=r.id AND i.appearance->>'merchant'=r.old_name RETURNING i.distributor_id
      )
      SELECT id FROM renamed`;
    if (!rows.length) return "Distributor not found.";
  } catch {
    return "Could not save the distributor name.";
  }
  revalidatePath("/", "layout");
  return null;
}


export async function createDistributor(input: string, currency: string) {
  await requireAdmin();
  const name = typeof input === "string" ? input.trim() : "";
  if (!name || name.length > 160 || /[\x00-\x1f]/.test(name)) return "Enter a distributor name up to 160 characters.";
  if (!currencies.some(code => code === currency)) return "Select a supported currency.";
  const { sql, distributor } = developmentConnection();
  try {
    const rows = await sql`INSERT INTO distributors(code,name,currency)
      SELECT ${distributor},${name},${currency} WHERE NOT EXISTS (SELECT 1 FROM distributors)
      ON CONFLICT (code) DO NOTHING RETURNING id`;
    if (!rows.length) return "A distributor is already configured. Check the deployment's distributor code.";
  } catch {
    return "Could not register the distributor. Check the database connection and migrations.";
  }
  revalidatePath("/", "layout");
  return null;
}
