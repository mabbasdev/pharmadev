export const selectableColumns = [
  { key: "type", label: "Type" },
  { key: "formula", label: "Formula" },
  { key: "sku", label: "SKU" },
  { key: "category", label: "Category" },
  { key: "supplier", label: "Preferred supplier" },
  { key: "barcode", label: "Barcode" },
  { key: "expiry", label: "Next lot expiry (PKT)" },
  { key: "stock", label: "Available stock" },
  { key: "purchase", label: "Reference purchase price" },
  { key: "oldPurchase", label: "Old purchase price" },
  { key: "selling", label: "Selling price" },
  { key: "warranty", label: "Warranty price" },
  { key: "prescription", label: "Prescription required" },
  { key: "status", label: "Status" },
  { key: "threshold", label: "Low-stock threshold" },
  { key: "medicineStatus", label: "Medicine status" },
] as const;

export type CatalogColumnKey = (typeof selectableColumns)[number]["key"];

export const defaultHiddenColumns: CatalogColumnKey[] = ["expiry", "barcode", "prescription"];

export function isCatalogColumnKey(value: unknown): value is CatalogColumnKey {
  return selectableColumns.some(({ key }) => key === value);
}

export type CatalogView = "medicines" | "stock";

export function catalogColumns(view: CatalogView) {
  return view === "stock" ? selectableColumns : selectableColumns.filter(({ key }) => key !== "threshold" && key !== "medicineStatus");
}

export const defaultStockHiddenColumns: CatalogColumnKey[] = ["expiry", "formula", "supplier", "barcode", "purchase", "oldPurchase", "selling", "prescription"];
