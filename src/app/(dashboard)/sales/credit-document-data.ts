import "server-only";
import { documentShareUrl } from "@/lib/inventory/document-share";
import { readItemRefunds,readRefundLines } from "@/lib/inventory/sales";
import { readInventoryDocuments } from "@/lib/inventory/ledger";
import { invoiceAmount,invoiceDiscount,invoiceUnits,lineGross } from "@/lib/inventory/invoice-arithmetic";
import { invoiceData } from "./invoice-data";

export async function creditDocumentData(id:string){
  const [[refund],lines]=await Promise.all([readItemRefunds({refundId:id}),readRefundLines(id)]);
  if(!refund)return null;
  const [sale]=await readInventoryDocuments("sale",refund.sale_id);
  if(!sale)return null;
  const original=await invoiceData(sale);
  const credit=invoiceUnits(refund.net)+invoiceUnits(refund.tax);
  const gross=lines.reduce((sum,line)=>sum+lineGross(line.unit_price,line.quantity),BigInt(0));
  const data={...original,shareUrl:documentShareUrl("credit",id),documentLabel:"Credit note",originalReference:sale.reference,documentNote:refund.reason,appliedCredit:invoiceAmount(credit-invoiceUnits(refund.payout)),reference:refund.reference,date:refund.posted_at,
    status:"Credit issued",issuer:refund.issuer,saleState:undefined,payment:refund.method,paid:"0",balance:"0",change:"0",refunded:refund.payout,
    subtotal:invoiceAmount(gross),discount:invoiceDiscount(gross,refund.net),net:refund.net,tax:refund.tax,total:invoiceAmount(credit),
    lines:lines.map(line=>{
      const item=original.lines.find(item=>item.layerId===line.layer_id);
      return {name:line.name,sku:item?.sku,type:item?.type,lot:line.lot??"",quantity:line.quantity,
        unitPrice:line.unit_price,amount:line.net,expiry:item?.expiry,supplier:item?.supplier,
        tax:line.tax??undefined,taxRate:item?.taxRate,
        discount:invoiceDiscount(lineGross(line.unit_price,line.quantity),line.net)};
    })};
  return {refund,data,total:Number(data.total)};
}
