export type LookupKind = "category" | "brand" | "unit" | "supplier" | "type";

export interface CatalogLookup {
  kind: LookupKind;
  id: string;
  name: string;
}

export interface CatalogMedicine {
  id: string;
  sku: string;
  name: string;
  generic_name: string;
  formula: string | null;
  barcode: string | null;
  category_id: string;
  brand_id: string|null;
  base_unit_id: string;
  category: string;
  brand: string|null;
  preferred_supplier_id:string|null;
  preferred_supplier:string|null;
  base_unit: string;
  medicine_type_code: string | null;
  medicine_type: string | null;
  requires_prescription: boolean;
  status: "active" | "inactive";
  warranty_price?: string | null;
  selling_price: string;
  purchase_price: string | null;
  old_purchase_price: string | null;
  latest_purchase_price: string | null;
  latest_supplier: string | null;
  currency: string;
  primary_image: string | null;
  image_urls: string | null;
  unallocated_quantity: number | null;
  available_quantity: number | null;
  nearest_expiry: string | null;
  low_stock_threshold: number;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export interface MedicineImage {
  slot: number;
  url: string;
}
