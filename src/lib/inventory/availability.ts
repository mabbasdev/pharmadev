import type { CatalogMedicine } from "./catalog-types";

export const availability = {
  "in-stock": { label: "In stock", tone: "bg-success/10 text-success" },
  "low-stock": { label: "Low stock", tone: "bg-warning/10 text-warning" },
  "out-of-stock": { label: "Out of stock", tone: "bg-destructive/10 text-destructive" },
  unrecorded: { label: "Not recorded", tone: "bg-muted text-foreground/75" },
} as const;

export function medicineAvailability(medicine: Pick<CatalogMedicine, "available_quantity" | "low_stock_threshold">): keyof typeof availability {
  const quantity = medicine.available_quantity;
  if (quantity === null) return "unrecorded";
  if (quantity === 0) return "out-of-stock";
  return quantity <= medicine.low_stock_threshold ? "low-stock" : "in-stock";
}
