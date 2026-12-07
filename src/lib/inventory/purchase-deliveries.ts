import type { PurchaseDraft } from "./ledger-types";

export const returnDispositions={
  replace:{label:"Await replacements",detail:"Keep the ordered quantities and leave the returned units open for delivery."},
  reduce:{label:"Reduce the purchase order",detail:"Remove the returned quantities from the order. Other outstanding items stay open."},
  close:{label:"Close the remaining order",detail:"Cancel every outstanding delivery on this order, including any items that had not arrived."},
} as const;
export type ReturnDisposition=keyof typeof returnDispositions;

export function deliverySuffix(part:number){
  let suffix="";
  for(let n=part;n>0;n=Math.floor((n-1)/26)){
    suffix=String.fromCharCode(65+(n-1)%26)+suffix;
  }
  return suffix;
}

export function purchaseProgress(order:PurchaseDraft){
  const ordered=order.items.reduce((sum,line)=>sum+line.quantity,0);
  const remaining=order.remaining.reduce((sum,line)=>sum+line.quantity,0);
  const receiving=order.closed_at?(order.close_action==="delete"?"Deleted":order.close_action==="close"?"Closed after return":"Revoked"):
    remaining===0?"Received":remaining<ordered?"Partially received":"Open";
  const hasOutstandingDelivery=remaining>0&&!order.closed_at;
  const hasPayment=Number(order.paid_total)>0;
  const settled=Number(order.payable)===0;
  let payment="Unpaid";
  if(order.receipt_count>0&&order.active_receipt_count===0)payment="Fully credited";
  else if(!hasOutstandingDelivery&&settled&&order.active_receipt_count>0)payment="Paid";
  else if(hasPayment)payment="Partially paid";
  return {ordered,remaining,receiving,payment,pendingPart:deliverySuffix(order.receipt_count+1)};
}
