import "server-only";
import type { PurchaseLine, Purchase, PurchaseReturn } from "@/lib/inventory/purchases";
import { documentShareUrl } from "@/lib/inventory/document-share";
import { invoiceAmount, lineGross, invoiceUnits } from "@/lib/inventory/invoice-arithmetic";
import type { InvoiceData, InvoiceLine } from "@/lib/inventory/invoices";
import type { InventoryDocument, Movement } from "@/lib/inventory/ledger-types";
import { readPurchaseSnapshot } from "@/lib/inventory/purchase-snapshots";

export async function purchaseInvoiceData(purchase:Purchase,rows:PurchaseLine[]):Promise<InvoiceData>{
  const snapshot=await readPurchaseSnapshot(purchase.id);
  const supplier=snapshot.supplier??purchase.supplier;
  const orderedRows=[...rows].sort((a,b)=>
    (snapshot.items[a.id]?.name??a.name).localeCompare(snapshot.items[b.id]?.name??b.name)
    || (snapshot.items[a.id]?.lot??a.lot).localeCompare(snapshot.items[b.id]?.lot??b.lot)
    || a.id.localeCompare(b.id));
  return {
    purchaseDocument:"invoice",documentLabel:"Purchase Invoice",reference:purchase.reference,
    date:purchase.received_on||purchase.posted_at,currency:purchase.currency,customer:supplier,
    warehouse:snapshot.warehouse??purchase.warehouse,customerGroup:null,payment:null,status:purchase.status,
    supplierReference:purchase.supplier_reference,purchaseOrderReference:purchase.order_reference,
    subtotal:purchase.total,discount:"0",net:purchase.net,taxRate:"0",tax:"0",total:purchase.total,
    paid:purchase.paid,credited:purchase.credit,refunded:purchase.refunded,balance:purchase.balance,change:"0",
    settings:snapshot.settings,
    lines:orderedRows.map(row=>{
      const item=snapshot.items[row.id];
      return {name:item?.name??row.name,sku:item?.sku??row.sku,type:item?item.type:row.medicine_type,supplier,
        lot:item?.lot??row.lot,expiry:item?item.expiry:row.expiry,quantity:row.units,
        unitPrice:row.unit_cost,amount:invoiceAmount(lineGross(row.unit_cost,row.units))};
    }),
  };
}

export async function goodsReceiptData(receipt:InventoryDocument,movements:Movement[],purchase?:Purchase):Promise<InvoiceData>{
  const snapshot=await readPurchaseSnapshot(receipt.id);
  const supplier=snapshot.supplier??receipt.supplier;
  const lines=movementLines(movements,supplier,snapshot.items);
  const total=purchase?.total??invoiceAmount(lines.reduce((sum,line)=>sum+invoiceUnits(line.amount),BigInt(0)));
  return {
    purchaseDocument:"receipt",goodsReceipt:true,documentLabel:"Goods Receipt",
    reference:receipt.reference||receipt.id.slice(0,8),date:receipt.received_on||receipt.posted_at,
    currency:receipt.currency,customer:supplier??"Opening stock",warehouse:snapshot.warehouse??receipt.warehouse,customerGroup:null,
    supplierReference:receipt.supplier_reference,purchaseOrderReference:purchase?.order_reference,
    status:purchase?.status??"Not applicable",payment:null,subtotal:total,discount:"0",net:purchase?.net??total,taxRate:"0",tax:"0",total,
    paid:purchase?.paid??"0",credited:purchase?.credit??"0",refunded:purchase?.refunded??"0",balance:purchase?.balance??"0",change:"0",
    settings:snapshot.settings,lines,
  };
}

export async function purchaseReturnData(record:PurchaseReturn,movements:Movement[]):Promise<InvoiceData>{
  const snapshot=await readPurchaseSnapshot(record.id);
  const supplier=snapshot.supplier??record.supplier;
  return {
    purchaseDocument:"return",documentLabel:record.revoked?"Purchase Revocation":"Purchase Return",
    reference:record.reference,originalReference:record.purchase_reference,date:record.posted_at,currency:record.currency,
    customer:supplier,warehouse:snapshot.warehouse??movements[0]?.warehouse??"",customerGroup:null,payment:null,status:record.status,
    subtotal:record.amount,discount:"0",net:record.amount,taxRate:"0",tax:"0",total:record.amount,
    paid:record.paid,refunded:"0",balance:record.balance,change:"0",shareUrl:documentShareUrl("purchase-return",record.id),
    settings:snapshot.settings,lines:movementLines(movements,supplier,snapshot.items),
  };
}

function movementLines(rows:Movement[],supplier:string|null,items:Awaited<ReturnType<typeof readPurchaseSnapshot>>["items"]):InvoiceLine[]{
  return rows.map(row=>{
    const quantity=Math.abs(row.delta);
    const item=row.layer_id?items[row.layer_id]:undefined;
    return {name:item?.name??row.medicine,sku:item?.sku??row.sku,type:item?item.type:row.medicine_type,
      supplier:supplier??undefined,lot:item?.lot??row.lot,expiry:item?item.expiry:row.expiry,quantity,unitPrice:row.unit_cost??"0",
      amount:invoiceAmount(lineGross(row.unit_cost??"0",quantity)),unknownCost:row.unit_cost===null};
  });
}
