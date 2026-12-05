import type { PurchaseDraft } from "./ledger-types";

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
  const receiving=order.closed_at?(order.close_action==="delete"?"Deleted":"Revoked"):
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
