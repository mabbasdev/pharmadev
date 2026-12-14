import { availability, medicineAvailability } from "./availability";
import { catalogColumns, type CatalogColumnKey } from "./catalog-columns";
import type { CatalogMedicine } from "./catalog-types";
import { formatExpiryCutoff } from "./expiry";

export const allCatalogOptions = "all";

export type CatalogSelection = {
  q: string;
  category: string;
  brand?:string;
  supplier?:string;
  stock: string;
};

function normalizeSearch(value: string) {
  return value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
}

export function filterCatalog(medicines: CatalogMedicine[], selection: CatalogSelection) {
  const needle = normalizeSearch(selection.q);
  const barcodeNeedle = /^[0-9\s-]+$/.test(needle) ? needle.replace(/[\s-]/g, "") : "";
  return medicines.filter(medicine => {
    const matchesSearch = !needle || [medicine.name, medicine.generic_name, medicine.formula, medicine.sku, medicine.barcode, medicine.preferred_supplier]
      .some(value => value !== null && normalizeSearch(value).includes(needle))
      || (barcodeNeedle !== "" && medicine.barcode?.includes(barcodeNeedle));
    return matchesSearch
      && (selection.category === allCatalogOptions || medicine.category_id === selection.category)
      && (!selection.brand || selection.brand === allCatalogOptions || medicine.brand_id === selection.brand)
      && (!selection.supplier || selection.supplier===allCatalogOptions || medicine.preferred_supplier_id===selection.supplier)
      && (selection.stock === allCatalogOptions || medicineAvailability(medicine) === selection.stock);
  });
}

export function medicineTableColumns(keys: CatalogColumnKey[]) {
  return catalogColumns("medicines").filter(({ key }) => keys.includes(key));
}

export function publicMedicineColumns(keys: CatalogColumnKey[]) {
  return keys.filter(key => key !== "purchase" && key !== "oldPurchase" && key !== "supplier" && key !== "warranty");
}

export function medicineTableCells(medicine: CatalogMedicine): Record<CatalogColumnKey, string | number | null> {
  const stock = availability[medicineAvailability(medicine)].label;
  return {
    type: medicine.medicine_type, formula: medicine.formula, sku: medicine.sku,
    category: medicine.category, supplier: medicine.preferred_supplier, barcode: medicine.barcode,
    expiry: medicine.nearest_expiry ? formatExpiryCutoff(medicine.nearest_expiry) : null,
    stock: medicine.available_quantity, purchase: medicine.purchase_price === null ? null : Number(medicine.purchase_price),
    oldPurchase: medicine.old_purchase_price === null ? null : Number(medicine.old_purchase_price),
    selling: Number(medicine.selling_price), warranty: medicine.warranty_price ? Number(medicine.warranty_price) : null, prescription: medicine.requires_prescription ? "Yes" : "No",
    status: medicine.status === "inactive" ? `${stock} · Inactive` : stock,
    threshold: medicine.low_stock_threshold, medicineStatus: medicine.status,
  };
}
