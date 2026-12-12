import "server-only";
import { documentShareUrl } from "@/lib/inventory/document-share";
import { itemTotal } from "@/lib/inventory/group-pricing";
import type { InvoiceData } from "@/lib/inventory/invoices";
import type { PurchaseDraft } from "@/lib/inventory/ledger-types";
import { readPurchaseSnapshot } from "@/lib/inventory/purchase-snapshots";

export async function purchaseOrderDocumentData(order:PurchaseDraft):Promise<InvoiceData>{
  const snapshot=await readPurchaseSnapshot(order.id,true);
  const supplier=snapshot.supplier??order.supplier;
  const total=itemTotal(order.items)??"0";
  return {
    documentLabel:"Purchase Order",purchaseOrder:true,purchaseDocument:"order",shareUrl:documentShareUrl("order",order.id),
    reference:order.reference,date:order.ordered_on,currency:order.currency,customer:supplier,warehouse:"",
    customerGroup:null,payment:null,status:order.closed_at?(order.close_action==="delete"?"Deleted":order.close_action==="close"?"Closed after return":"Revoked"):
      order.remaining.length===0?"Received":order.receipt_count?"Part received":"Open",
    subtotal:total,discount:"0",net:total,taxRate:"0",tax:"0",total,paid:"0",balance:"0",change:"0",refunded:"0",
    settings:snapshot.settings,
    lines:order.items.map(line=>{
      const item=snapshot.items[line.medicineId];
      return {name:item?.name??line.medicineName??line.sku??"Medicine",sku:item?.sku??line.sku,type:item?.type,
        supplier,lot:"",quantity:line.quantity,unitPrice:line.unitPrice??"0",amount:itemTotal([line])??"0"};
    }),
  };
}
