import "server-only";
import { documentShareUrl } from "@/lib/inventory/document-share";
import { readItemRefunds,readRefundLines } from "@/lib/inventory/sales";
import { readInventoryDocuments } from "@/lib/inventory/ledger";
import { invoiceData } from "./invoice-data";

export async function creditDocumentData(id:string){
  const [[refund],lines]=await Promise.all([readItemRefunds({refundId:id}),readRefundLines(id)]);
  if(!refund)return null;
  const [sale]=await readInventoryDocuments("sale",refund.sale_id);
  if(!sale)return null;
  const original=await invoiceData(sale);
  const total=Number(refund.net)+Number(refund.tax);
  const data={...original,shareUrl:documentShareUrl("credit",id),documentLabel:"Credit note",originalReference:sale.reference,documentNote:refund.reason,appliedCredit:(total-Number(refund.payout)).toFixed(4),reference:refund.reference,date:refund.posted_at,
    status:"Credit issued",payment:refund.method,paid:"0",balance:"0",change:"0",refunded:refund.payout,
    subtotal:refund.net,discount:"0",net:refund.net,tax:refund.tax,total:total.toFixed(4),
    lines:lines.map(line=>({name:line.name,lot:line.lot??"",quantity:line.quantity,unitPrice:line.unit_price,amount:line.net}))};
  return {refund,data,total};
}
