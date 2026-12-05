import "server-only";
import { documentShareUrl } from "@/lib/inventory/document-share";
import { invoiceDefaults, type InvoiceData } from "@/lib/inventory/invoices";
import type { InventoryDocument, SaleQuote } from "@/lib/inventory/ledger-types";
import { readInvoiceSettings } from "@/lib/inventory/sales";

export async function invoiceData(sale:InventoryDocument):Promise<InvoiceData> {
  const settings=sale.invoice_appearance
    ? {...invoiceDefaults,...JSON.parse(sale.invoice_appearance)}
    : await readInvoiceSettings();
  const lines=(JSON.parse(sale.sale_lines??"[]") as SaleQuote["lines"]).map(line=>({
    name:line.name,lot:line.lot,quantity:line.quantity,unitPrice:line.unitPrice,amount:line.revenue,
  }));
  const subtotal=lines.reduce((total,line)=>total+Number(line.unitPrice)*line.quantity,0);
  return {
    settings,lines,shareUrl:documentShareUrl("invoice",sale.id),reference:sale.reference,date:sale.posted_at,warehouse:sale.warehouse,
    customer:sale.customer||"Walk-in customer",customerGroup:sale.customer_group,payment:sale.payment,
    currency:sale.currency,taxRate:sale.tax_rate??"0",status:sale.payment_status??"Unpaid",
    subtotal:subtotal.toFixed(2),discount:Math.max(0,subtotal-Number(sale.net??0)).toFixed(2),
    net:sale.net??"0",tax:sale.tax??"0",total:sale.total??"0",paid:sale.paid??"0",balance:sale.balance??"0",
    credited:sale.credited_total??"0",refunded:sale.refunded_amount??"0",change:sale.change??"0",
  };
}
