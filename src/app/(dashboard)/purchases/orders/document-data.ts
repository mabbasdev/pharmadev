import "server-only";
import { developmentConnection } from "@/lib/db/development";
import { documentShareUrl } from "@/lib/inventory/document-share";
import { itemTotal } from "@/lib/inventory/group-pricing";
import type { InvoiceData } from "@/lib/inventory/invoices";
import type { PurchaseDraft } from "@/lib/inventory/ledger-types";
import { readInvoiceSettings } from "@/lib/inventory/sales";

export async function purchaseOrderDocumentData(order:PurchaseDraft):Promise<InvoiceData>{
  const settings=await readInvoiceSettings();
  const total=itemTotal(order.items)??"0";
  const {sql,distributor}=developmentConnection();
  const ids=JSON.stringify(order.items.map(line=>line.medicineId));
  const catalog=await sql`SELECT m.id,m.sku,t.name AS type FROM medicines m
    JOIN distributors d ON d.id=m.distributor_id
    LEFT JOIN medicine_types t ON t.code=m.medicine_type_code
    WHERE d.code=${distributor} AND m.id IN (SELECT value::uuid FROM jsonb_array_elements_text(${ids}::jsonb))`;
  const items=new Map(catalog.map(item=>[item.id,item]));
  return {
    documentLabel:"Purchase Order",purchaseOrder:true,purchaseDocument:"order",shareUrl:documentShareUrl("order",order.id),
    reference:order.reference,date:order.ordered_on,currency:order.currency,customer:order.supplier,warehouse:"",
    customerGroup:null,payment:null,status:order.closed_at?(order.close_action==="delete"?"Deleted":order.close_action==="close"?"Closed after return":"Revoked"):
      order.remaining.length===0?"Received":order.receipt_count?"Part received":"Open",
    subtotal:total,discount:"0",net:total,taxRate:"0",tax:"0",total,paid:"0",balance:"0",change:"0",refunded:"0",
    settings,
    lines:order.items.map(line=>{
      const item=items.get(line.medicineId);
      return {name:line.medicineName??line.sku??"Medicine",sku:line.sku??item?.sku,type:item?.type,
        supplier:order.supplier,lot:"",quantity:line.quantity,unitPrice:line.unitPrice??"0",amount:itemTotal([line])??"0"};
    }),
  };
}
