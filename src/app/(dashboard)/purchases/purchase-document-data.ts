import "server-only";
import type { PurchaseLine, Purchase, PurchaseReturn } from "@/lib/inventory/purchases";
import { documentShareUrl } from "@/lib/inventory/document-share";
import { invoiceAmount, lineGross, invoiceUnits } from "@/lib/inventory/invoice-arithmetic";
import type { InvoiceData, InvoiceLine } from "@/lib/inventory/invoices";
import type { InventoryDocument, Movement } from "@/lib/inventory/ledger-types";
import { readInvoiceSettings } from "@/lib/inventory/sales";

export async function purchaseInvoiceData(purchase:Purchase,rows:PurchaseLine[]):Promise<InvoiceData>{
  return {
    purchaseDocument:"invoice",documentLabel:"Purchase Invoice",reference:purchase.reference,
    date:purchase.received_on||purchase.posted_at,currency:purchase.currency,customer:purchase.supplier,
    warehouse:purchase.warehouse,customerGroup:null,payment:null,status:purchase.status,
    supplierReference:purchase.supplier_reference,purchaseOrderReference:purchase.order_reference,
    subtotal:purchase.total,discount:"0",net:purchase.net,taxRate:"0",tax:"0",total:purchase.total,
    paid:purchase.paid,credited:purchase.credit,refunded:purchase.refunded,balance:purchase.balance,change:"0",
    settings:await readInvoiceSettings(),
    lines:rows.map(row=>({name:row.name,sku:row.sku,type:row.medicine_type,supplier:purchase.supplier,lot:row.lot,expiry:row.expiry,quantity:row.units,
      unitPrice:row.unit_cost,amount:invoiceAmount(lineGross(row.unit_cost,row.units))})),
  };
}

export async function goodsReceiptData(receipt:InventoryDocument,movements:Movement[],purchase?:Purchase):Promise<InvoiceData>{
  const lines=movementLines(movements,receipt.supplier);
  const total=purchase?.total??invoiceAmount(lines.reduce((sum,line)=>sum+invoiceUnits(line.amount),BigInt(0)));
  return {
    purchaseDocument:"receipt",goodsReceipt:true,documentLabel:"Goods Receipt",
    reference:receipt.reference||receipt.id.slice(0,8),date:receipt.received_on||receipt.posted_at,
    currency:receipt.currency,customer:receipt.supplier??"Opening stock",warehouse:receipt.warehouse,customerGroup:null,
    supplierReference:receipt.supplier_reference,purchaseOrderReference:purchase?.order_reference,
    status:purchase?.status??"Not applicable",payment:null,subtotal:total,discount:"0",net:purchase?.net??total,taxRate:"0",tax:"0",total,
    paid:purchase?.paid??"0",credited:purchase?.credit??"0",refunded:purchase?.refunded??"0",balance:purchase?.balance??"0",change:"0",
    settings:await readInvoiceSettings(),lines,
  };
}

export async function purchaseReturnData(record:PurchaseReturn,movements:Movement[]):Promise<InvoiceData>{
  return {
    purchaseDocument:"return",documentLabel:record.revoked?"Purchase Revocation":"Purchase Return",
    reference:record.reference,originalReference:record.purchase_reference,date:record.posted_at,currency:record.currency,
    customer:record.supplier,warehouse:movements[0]?.warehouse??"",customerGroup:null,payment:null,status:record.status,
    subtotal:record.amount,discount:"0",net:record.amount,taxRate:"0",tax:"0",total:record.amount,
    paid:record.paid,refunded:"0",balance:record.balance,change:"0",shareUrl:documentShareUrl("purchase-return",record.id),
    settings:await readInvoiceSettings(),lines:movementLines(movements,record.supplier),
  };
}

function movementLines(rows:Movement[],supplier:string|null):InvoiceLine[]{
  return rows.map(row=>{
    const quantity=Math.abs(row.delta);
    return {name:row.medicine,sku:row.sku,type:row.medicine_type,supplier:supplier??undefined,lot:row.lot,expiry:row.expiry,quantity,unitPrice:row.unit_cost??"0",
      amount:invoiceAmount(lineGross(row.unit_cost??"0",quantity)),unknownCost:row.unit_cost===null};
  });
}
