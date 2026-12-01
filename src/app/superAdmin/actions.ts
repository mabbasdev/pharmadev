"use server";

import { revalidatePath } from "next/cache";
import { developmentConnection, isDevelopment } from "@/lib/db/development";
import { findFeature } from "@/lib/features/definitions";
import { currencies } from "@/lib/settings/currencies";
import { writeFeatureSetting } from "@/lib/features/settings";

export async function setFeaturePolicy(key: unknown, field: unknown, value: unknown) {
  const feature = findFeature(key);
  if (!isDevelopment() || !feature || (field !== "hidden" && field !== "enabled") || typeof value !== "boolean") {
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
  if (!isDevelopment() || !currencies.some((code) => code === currency)) return "Choose a supported currency.";
  try {
    const { sql, distributor } = developmentConnection();
    const rows = await sql`UPDATE distributors SET currency = ${currency} WHERE code = ${distributor} RETURNING code`;
    if (!rows.length) return "The distributor could not be found.";
  } catch {
    return "Could not save the currency.";
  }
  revalidatePath("/", "layout");
  return null;
}
