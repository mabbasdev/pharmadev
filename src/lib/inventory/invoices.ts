export const invoiceDefaults = {
  merchant: "PharmaDev",
  address: "",
  phone: "",
  email: "",
  website: "",
  footer: "Thank you for your purchase. Please keep this receipt for your records.",
  thermalWidth: "80",
};

export type InvoiceSettings = typeof invoiceDefaults;

export const saleColumns = {
  posted_at: "Date",
  customer: "Customer",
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

export type InvoiceLine = {
  name: string;
  lot: string;
  quantity: number;
  unitPrice: string;
  amount: string;
};

export type InvoiceData = {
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
