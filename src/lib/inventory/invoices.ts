export const invoiceDefaults = {
  merchant: "PharmaDev",
  address: "",
  phone: "",
  email: "",
  website: "",
  footer: "Thank you for choosing us. We appreciate your business.",
  thermalWidth: "80",
  logo: "",
  owner: "",
  businessLicense: "",
  licenseExpiry: "",
  registration: "",
  taxNumber: "",
  businessDescription: "",
  paymentTerms: "",
  warranty: "",
  reverseNote: "Please see the reverse side for payment terms and warranty information.",

};

export type InvoiceSettings = typeof invoiceDefaults;

export const saleColumns = {
  posted_at: "Date",
  customer: "Customer",
  regular_pricing: "Regular pricing",
  warranty_pricing: "Warranty pricing",
  seller_name: "Seller",
  warehouse: "Warehouse",
  units: "Units sold",
  units_returned: "Units returned",
  net_units: "Net units",
  net: "Subtotal",
  tax: "Tax",
  total: "Total",
  paid: "Paid",
  balance: "Balance",
  payment: "Payment method",
  payment_status: "Status",
  shipment_status: "Shipment",
} as const;

export type SaleColumn = keyof typeof saleColumns;
export const defaultSaleHidden: SaleColumn[] = ["warehouse", "net", "tax", "payment"];

export function invoiceItemName(name:string,type?:string|null){
  return type ? `${name} · ${type}` : name;
}

export type InvoiceLine = {
  name: string;
  sku?: string;
  type?: string | null;
  lot: string;
  quantity: number;
  unitPrice: string;
  amount: string;
  expiry?: string | null;
  layerId?: string;
  supplier?:string;
  discount?: string;
  tax?: string;
  taxRate?: string;
  unknownCost?: boolean;
};

export type InvoiceData = {
  salesInvoice?: boolean;
  pricingTier?: import("./pricing-tier").PricingTier;
  purchaseDocument?: "order" | "invoice" | "receipt" | "return";
  supplierReference?: string | null;
  purchaseOrderReference?: string | null;
  issuer?: string | null;
  customerId?: string | null;
  customerPhone?: string | null;
  customerAddress?: string | null;
  customerLicense?: string | null;
  shipmentStatus?: string;
  riderName?: string | null;
  riderPhone?: string | null;
  recordedPayments?: string;
  saleState?: string;
  goodsReceipt?:boolean;
  documentLabel?: string;
  shareUrl?:string;
  purchaseOrder?:boolean;
  originalReference?: string;
  documentNote?:string;
  appliedCredit?:string;
  credited?:string;
  reference: string;
  date: string;
  warehouse: string;
  customer: string;
  customerGroup: string | null;
  currency: string;
  taxRate: string;
  payment: string | null;
  status: string;
  subtotal: string;
  discount: string;
  net: string;
  tax: string;
  total: string;
  paid: string;
  balance: string;
  change: string;
  refunded: string;
  lines: InvoiceLine[];
  settings: InvoiceSettings;
};
