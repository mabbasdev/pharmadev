export type Warehouse = { id: string; name: string; code: string; location: string; active: boolean; version: string; physical: string; saleable: string; legacy: string; in_transit: string };
export type Batch = {
  warehouse_names: string[]; id: string; medicine_id: string; medicine: string; sku: string; lot_number: string; expires_on: string; expires_time: string | null; expiry_cutoff: string; selling_price: string | null; effective_price: string; warranty_price: string | null; held: boolean; notes: string; version: string; physical: string; saleable: string; in_transit: string; received: string; cost_min: string; cost_max: string };
export type Layer = { held: boolean; selling_price: string | null; warranty_price: string | null; medicine_id: string; id: string; batch_id: string; warehouse_id: string; warehouse: string; medicine: string; lot: string; quantity: string; unit_cost: string | null; receipt_reference: string; receipt_id: string; origin_reference:string; origin_id:string; origin_kind:string; origin_supplier:string|null; sku:string };
export type Movement = { id: string; layer_id?:string; group_code: string | null; document_id: string; kind: string; warehouse: string; destination: string | null; medicine: string; sku?:string; medicine_type?:string|null; lot: string; expiry?: string | null; delta: number; unit_cost: string | null; unit_price: string | null; revenue: string | null; currency: string; reference: string; posted_at: string };
export type InventoryDocument = {
  seller_name?: string;
  pricing_tier?: import("./pricing-tier").PricingTier | null;
  walk_in_note?:string|null;
  received_on?:string|null; supplier_reference?:string|null; receipt_mode?:string|null; receipt_revoked?:boolean; order_id?:string|null; id: string; kind: string; supplier: string | null; customer: string | null; customer_id?:string|null; subtotal?:string|null; units_returned?:string; net_units?:string; warehouse: string; destination: string | null; group_code: string | null; outstanding: boolean; completion: string | null; currency: string; reference: string; reason: string | null; posted_at: string; net: string | null; cost: string | null; profit: string | null; total: string | null; tax: string | null; paid:string|null; balance:string|null; payment_status:"Paid"|"Partial"|"Unpaid"|"Refunded"|"Partially refunded"|"Revised"|null;
  replacement_id:string|null; revised_from:string|null; shipment_status:string|null;
  invoice_appearance:string|null; archived_at:string|null; archive_reason:string|null; credited_total:string|null; refunded_amount:string|null; refund_method:string|null; reversal_reason:string|null;
  sale_lines:string|null; tax_rate:string|null; customer_group:string|null; customer_kind:string|null; units:string; change:string|null; payment: string | null };
export type TemplateItem = { medicineId: string; quantity: number; unitPrice?: string | null; medicineName?: string; sku?: string; unit?: string };
export type OrderTemplate = { group_code: string | null; id: string; name: string; version: string; items: TemplateItem[] };
export type SaleQuote = {
  pricingTier?: import("./pricing-tier").PricingTier;
  customerDiscount?:string;
  lines: { layerId: string; name: string; lot: string; quantity: number; unitPrice: string; revenue: string; pricingTier?: "warranty"; pricingLicense?: string; lineTax?: string; lineTaxRate?: string; itemDiscount?: string }[];
  net: string; tax: string; total: string; cost: string | null; profit: string | null;
};
export type PurchaseDraft = { version:string; closed_at:string|null; close_action:"revoke"|"delete"|"close"|null; group_code: string | null; group_name: string | null; currency: string; id: string; supplier_id: string; supplier: string; reference: string; items: TemplateItem[]; remaining: TemplateItem[]; cancelled: TemplateItem[]; ordered_on:string; created_at: string; receipt_count: number; active_receipt_count:number; paid_total:string; payable:string; receipts:{id:string;reference:string}[] };
