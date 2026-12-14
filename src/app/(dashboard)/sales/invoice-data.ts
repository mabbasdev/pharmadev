import "server-only";
import { developmentConnection } from "@/lib/db/development";
import { documentShareUrl } from "@/lib/inventory/document-share";
import { invoiceDefaults, type InvoiceData } from "@/lib/inventory/invoices";
import type { InventoryDocument, SaleQuote } from "@/lib/inventory/ledger-types";
import { invoiceAmount,invoiceDiscount,lineGross } from "@/lib/inventory/invoice-arithmetic";
import { readInvoiceSettings } from "@/lib/inventory/sales";

type ItemIdentity={sku?:string;type?:string|null};

type Snapshot={issuer?:string;customer?:{id?:string;phone?:string;address?:string;license?:string}|null;expiries?:Record<string,string|null>;suppliers?:Record<string,string>};

export async function invoiceData(sale:InventoryDocument):Promise<InvoiceData> {
  const {sql,distributor}=developmentConnection();
  const [row]=await sql`
    SELECT n.sales_snapshot::text AS snapshot,
      i.result->>'pricingTier' AS pricing_tier,i.result->>'pricingLicense' AS pricing_license,
      (CASE WHEN n.sales_snapshot ? 'itemIdentity' THEN n.sales_snapshot->'itemIdentity'
        ELSE sale_line_item_identity(n.distributor_id,n.sale_id) END)::text AS item_identity,
      (CASE WHEN n.sales_snapshot ? 'suppliers' THEN n.sales_snapshot->'suppliers' ELSE sale_line_supplier_names(n.distributor_id,n.sale_id) END)::text AS suppliers,n.delivery_snapshot->>'address' AS original_address,
      c.customer_code,a.paid::text AS recorded_payments,r.rider_name,r.rider_phone
    FROM sale_invoice_numbers n JOIN distributors d ON d.id=n.distributor_id
    JOIN inventory_documents i ON (i.distributor_id,i.id)=(n.distributor_id,n.sale_id)
    LEFT JOIN pos_customers c ON c.distributor_id=n.distributor_id AND c.id::text=i.details->>'customerId'
    LEFT JOIN pos_sale_accounts a ON (a.distributor_id,a.id)=(n.distributor_id,n.sale_id)
    LEFT JOIN sale_rider_assignments r ON (r.distributor_id,r.sale_id)=(n.distributor_id,n.sale_id)
    WHERE d.code=${distributor} AND n.sale_id=${sale.id}`;
  const snapshot:Snapshot|null=row?.snapshot?JSON.parse(row.snapshot):null;
  const settings=sale.invoice_appearance?{...invoiceDefaults,...JSON.parse(sale.invoice_appearance)}:await readInvoiceSettings();
  const suppliers:Record<string,string>=row?.suppliers?JSON.parse(row.suppliers):{};
  const items:Record<string,ItemIdentity>=row?.item_identity?JSON.parse(row.item_identity):{};
  const lines=(JSON.parse(sale.sale_lines??"[]") as SaleQuote["lines"]).map(line=>({
    name:line.name,...items[line.layerId],supplier:suppliers[line.layerId],lot:line.lot,quantity:line.quantity,unitPrice:line.unitPrice,amount:line.revenue,
    layerId:line.layerId,expiry:snapshot?.expiries?.[line.layerId],
    tax:line.lineTax,taxRate:line.lineTaxRate,
    discount:invoiceDiscount(lineGross(line.unitPrice,line.quantity),line.revenue),
  }));
  const subtotal=lines.reduce((total,line)=>total+lineGross(line.unitPrice,line.quantity),BigInt(0));
  const reversed=Boolean(sale.reversal_reason);
  const balance=reversed?"0":sale.balance??"0";
  const paid=reversed?"0":sale.paid??"0";
  const credited=sale.credited_total??"0";
  const state=reversed?"Reversed":sale.payment_status==="Refunded"?"Returned in full":Number(credited)>0?"Partially returned":undefined;
  return {
    salesInvoice:true,pricingTier:row?.pricing_tier==="warranty"?"warranty":"regular",settings,lines,shareUrl:documentShareUrl("invoice",sale.id),reference:sale.reference,date:sale.posted_at,warehouse:sale.warehouse,
    customer:sale.customer||"Walk-in customer",customerGroup:sale.customer_group,payment:sale.payment,
    customerId:snapshot?snapshot.customer?.id:row?.customer_code,customerPhone:snapshot?.customer?.phone,
    customerAddress:snapshot?snapshot.customer?.address:row?.original_address,customerLicense:row?.pricing_license??snapshot?.customer?.license,
    issuer:snapshot?.issuer,shipmentStatus:sale.shipment_status??undefined,riderName:row?.rider_name,riderPhone:row?.rider_phone,
    currency:sale.currency,taxRate:sale.tax_rate??"0",
    status:Number(balance)>0?(Number(paid)>0?"Partially Paid":"Unpaid"):(state==="Returned in full"||reversed?"No Payment Due":"Paid"),
    saleState:state,subtotal:invoiceAmount(subtotal),discount:invoiceDiscount(subtotal,sale.net??"0"),
    net:sale.net??"0",tax:sale.tax??"0",total:sale.total??"0",paid,balance,
    recordedPayments:row?.recorded_payments??paid,credited,refunded:sale.refunded_amount??"0",change:sale.change??"0",
  };
}
