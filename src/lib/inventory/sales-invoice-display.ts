import { invoiceRoundingAdjustment, invoiceUnits } from "./invoice-arithmetic";
import { formatCurrency } from "@/lib/utils";
import { invoiceDefaults, invoiceItemName, type InvoiceData, type InvoiceLine } from "./invoices";

export const salesInvoiceQrOptions={margin:4,width:288,errorCorrectionLevel:"M"} as const;
export const warrantyInvoiceLabel="WARRANTY - LICENSED SALE";
export const pharmaDevUrl="https://pharmadev.net";
const pakistan="Asia/Karachi";
const dateFormat=new Intl.DateTimeFormat("en-GB",{day:"2-digit",month:"short",year:"numeric",timeZone:pakistan});
const expiryFormat=new Intl.DateTimeFormat("en-GB",{day:"2-digit",month:"short",year:"numeric",timeZone:"UTC"});
const states:Record<string,string>={walk_in:"Walk-in",collection:"Customer collection",pending:"Pending shipment",dispatched:"Dispatched",picked_up:"Picked up",delivered:"Delivered"};

function invoiceItemText(line:InvoiceLine){
  return [invoiceItemName(line.name,line.type),line.supplier||"—"].join("\n");
}

export function shipmentLabel(state:string|undefined){
  return state?states[state]??state:"—";
}

export function salesInvoiceDisplay(data:InvoiceData){
  const money=(value:string|undefined)=>formatCurrency(value??"0",data.currency);
  if(data.purchaseDocument)return purchaseDisplay(data,data.purchaseDocument,money);
  const date=dateFormat.format(new Date(data.date)).replace(/ (\d{4})$/,", $1");
  const credit=Boolean(data.originalReference);
  const hasLineTax=data.lines.some(line=>line.tax!==undefined);
  const number=new Intl.NumberFormat("en",{minimumFractionDigits:data.currency==="JPY"?0:2,maximumFractionDigits:4});
  const lineMoney=(value:string)=>number.format(Number(value));
  const terms=[["Payment terms",data.settings.paymentTerms],
    ...(data.pricingTier==="warranty"?[["Coverage terms",data.settings.warranty]]:[])].filter(([,value])=>value);
  const rounding=invoiceRoundingAdjustment(invoiceUnits(data.subtotal),data.net);
  const moneyRows:[string,string][]=[
    ["Gross subtotal",money(data.subtotal)],["Discount",Number(data.discount)>0?money(data.discount):"—"],
    ...(Number(rounding)>0?[["Rounding adjustment",money(rounding)] as [string,string]]:[]),
    [credit?"Tax credited":hasLineTax?"Tax by item":`Tax (${Number(data.taxRate)}%)`,money(data.tax)],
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
    reverseNote:data.settings.reverseNote||invoiceDefaults.reverseNote,
    statusDetail:!credit&&Number(data.balance)>0
      ? `Received ${money(data.recordedPayments)} · Due ${money(data.balance)}` : "",
    title:credit?"Credit Note":data.pricingTier==="warranty"?"Warranty Sales Invoice":"Sales Invoice",
    counterpartyTitle:"Customer",
    contextTitle:"Delivery",
    invoice:[[credit?"Credit note #":"Invoice #",data.reference],["Invoice date",date],["Issued by",data.issuer||"—"],
      ...(data.originalReference?[["Original invoice",data.originalReference]]:[])],
    customer:[["Customer",data.customer],["Customer ID",data.customerId||"—"],["Phone",data.customerPhone||"—"],
      ["Address",data.customerAddress||"—"],["License #",data.customerLicense||"—"]],
    delivery:[["Delivery status",shipmentLabel(data.shipmentStatus)],["Delivery man",data.riderName||"—"],["Phone #",data.riderPhone||"—"]],
    headlines:["No.","SKU","Item / company","Batch / expiry","Qty","Unit rate","Discount","Tax","Line net"],
    lines:data.lines.map((line,index)=>[String(index+1),line.sku||"—",invoiceItemText(line),
      [line.lot||"—",formatExpiry(line.expiry)].join("\n"),String(line.quantity),lineMoney(line.unitPrice),
      Number(line.discount)>0?lineMoney(line.discount!):"—",
      line.tax===undefined?"—":[lineMoney(line.tax),`${Number(line.taxRate??0)}%`].join("\n"),lineMoney(line.amount)]),
    moneyRows,terms,
  };
}


function formatExpiry(value:string|null|undefined){
  if(!value)return "—";
  const parsed=new Date(value+"T12:00:00Z");
  return Number.isNaN(parsed.getTime())?"—":expiryFormat.format(parsed);
}

function purchaseDisplay(data:InvoiceData,kind:NonNullable<InvoiceData["purchaseDocument"]>,money:(value:string|undefined)=>string){
  const order=kind==="order",returned=kind==="return";
  const title=data.documentLabel??{order:"Purchase Order",invoice:"Purchase Invoice",receipt:"Goods Receipt",return:"Purchase Return"}[kind];
  const terms=data.settings.paymentTerms?[["Payment terms",data.settings.paymentTerms]]:[];
  const unknownCost=data.lines.some(line=>line.unknownCost);
  const moneyRows:[string,string][]=returned
    ? [["Supplier credit",money(data.total)],["Refund received",money(data.paid)],["Refund outstanding",money(data.balance)]]
    : [[order?"Order total":unknownCost?"Known receipt cost":"Gross receipt",
      unknownCost&&data.lines.every(line=>line.unknownCost)?"—":money(data.total)]];
  if(!order&&!returned&&data.status!=="Not applicable"){
    moneyRows.push(["Supplier credits",money(data.credited)],["Net purchase cost",money(data.net)],
      ["Payments made",money(data.paid)],["Refunds received",money(data.refunded)],["Balance due",money(data.balance)]);
  }
  const invoice=[
    ["Reference #",data.reference],
    ["Date",dateFormat.format(new Date(data.date)).replace(/ (\d{4})$/,", $1")],
    ["Status",data.status],
    ...(data.originalReference?[["Original purchase",data.originalReference]]:[]),
  ];
  return {
    title,counterpartyTitle:"Supplier",contextTitle:order?"Order details":"Purchase details",
    statusDetail:"",invoice,
    reverseNote:data.settings.reverseNote&&data.settings.reverseNote!==invoiceDefaults.reverseNote
      ? data.settings.reverseNote : "Please see the reverse side for payment terms.",
    customer:[["Supplier",data.customer],...(data.supplierReference?[["Supplier document #",data.supplierReference]]:[])],
    delivery:[["Currency",data.currency],...(data.warehouse?[["Warehouse",data.warehouse]]:[]),
      ...(data.purchaseOrderReference?[["Purchase order #",data.purchaseOrderReference]]:[])],
    headlines:["No.","Item SKU","Item name","Batch no.","Expiry","Qty","Rate","Subtotal"],
    lines:data.lines.map((line,index)=>[String(index+1),line.sku||"—",invoiceItemText(line),line.lot||"—",formatExpiry(line.expiry),
      String(line.quantity),line.unknownCost?"—":money(line.unitPrice),line.unknownCost?"—":money(line.amount)]),
    terms,moneyRows,
  };
}
