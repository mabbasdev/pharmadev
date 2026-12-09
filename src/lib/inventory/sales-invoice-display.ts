import { formatCurrency } from "@/lib/utils";
import type { InvoiceData } from "./invoices";

export const salesInvoiceQrOptions={margin:4,width:288,errorCorrectionLevel:"M"} as const;
export const pharmaDevUrl="https://pharmadev.net";
const pakistan="Asia/Karachi";
const dateFormat=new Intl.DateTimeFormat("en-GB",{day:"2-digit",month:"short",year:"numeric",timeZone:pakistan});
const expiryFormat=new Intl.DateTimeFormat("en-GB",{month:"short",year:"numeric",timeZone:"UTC"});
const states:Record<string,string>={walk_in:"Walk-in",collection:"Customer collection",pending:"Pending shipment",dispatched:"Dispatched",picked_up:"Picked up",delivered:"Delivered"};

export function shipmentLabel(state:string|undefined){
  return state?states[state]??state:"—";
}

export function salesInvoiceDisplay(data:InvoiceData){
  const money=(value:string|undefined)=>formatCurrency(value??"0",data.currency);
  const date=dateFormat.format(new Date(data.date)).replace(/ (\d{4})$/,", $1");
  const credit=Boolean(data.originalReference);
  const terms=[["Payment terms",data.settings.paymentTerms],["Warranty",data.settings.warranty]].filter(([,value])=>value);
  const moneyRows:[string,string][]=[
    ["Gross subtotal",money(data.subtotal)],["Discount",Number(data.discount)>0?money(data.discount):"—"],
    [credit?"Tax credited":`Tax (${Number(data.taxRate)}%)`,money(data.tax)],
    [credit?"Total credit":"Invoice total",money(data.total)],
  ];
  if(credit){
    moneyRows.push(["Refund paid out",money(data.refunded)],["Credit applied to balance",money(data.appliedCredit)]);
  }else{
    if(Number(data.credited)>0)moneyRows.push(["Returns / credits",money(data.credited)]);
    moneyRows.push(["Payments received",money(data.recordedPayments)]);
    if(Number(data.refunded)>0)moneyRows.push(["Refund paid out",money(data.refunded)]);
    if(Number(data.credited)>0||Number(data.refunded)>0)moneyRows.push(["Payment retained",money(data.paid)]);
    if(Number(data.change)>0)moneyRows.push(["Cash change",money(data.change)]);
    moneyRows.push(["Amount due",money(data.balance)]);
  }
  return {
    statusDetail:!credit&&Number(data.balance)>0
      ? `Received ${money(data.recordedPayments)} · Due ${money(data.balance)}` : "",
    title:credit?"Credit Note":"Sales Invoice",
    invoice:[[credit?"Credit note #":"Invoice #",data.reference],["Invoice date",date],["Issued by",data.issuer||"—"],
      ["Payment status",data.status],...(data.saleState?[["Sale status",data.saleState]]:[]),
      ...(data.originalReference?[["Original invoice",data.originalReference]]:[])],
    customer:[["Customer",data.customer],["Customer ID",data.customerId||"—"],["Phone",data.customerPhone||"—"],
      ["Address",data.customerAddress||"—"],["License #",data.customerLicense||"—"]],
    delivery:[["Delivery status",shipmentLabel(data.shipmentStatus)],["Delivery man",data.riderName||"—"],["Phone #",data.riderPhone||"—"]],
    headlines:["No.","Item name","Batch no.","Expiry","Qty","Rate","Discount","Subtotal"],
    lines:data.lines.map((line,index)=>[String(index+1),line.name,line.lot||"—",
      line.expiry?expiryFormat.format(new Date(line.expiry+"T12:00:00Z")):"—",String(line.quantity),money(line.unitPrice),
      Number(line.discount)>0?money(line.discount):"—",money(line.amount)]),
    moneyRows,terms,
  };
}
