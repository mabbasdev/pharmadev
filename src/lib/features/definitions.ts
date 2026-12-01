export const features = {
  medicine_images: {
    label: "Medicine images",
    description: "Show placeholder images in the Medicines list and medicine details.",
  },
} as const;

export type FeatureKey = keyof typeof features;

export function isFeatureKey(key: unknown): key is FeatureKey {
  return typeof key === "string" && Object.hasOwn(features, key);
}
