"use server";

import { revalidatePath } from "next/cache";
import { catalogEnabled } from "@/lib/inventory/catalog";
import { isFeatureKey, type FeatureKey } from "@/lib/features/definitions";
import { writeFeatureSetting } from "@/lib/features/settings";

const affectedRoutes: Record<FeatureKey, string> = {
  medicine_images: "/inventory/medicines",
};

export async function setFeatureEnabled(key: FeatureKey, enabled: boolean) {
  if (!catalogEnabled() || !isFeatureKey(key) || typeof enabled !== "boolean") {
    return "This setting could not be changed.";
  }

  try {
    await writeFeatureSetting(key, enabled);
  } catch {
    return "Could not save the feature setting. Check your database connection and try again.";
  }

  revalidatePath("/superAdmin");
  revalidatePath(affectedRoutes[key]);
  return null;
}
