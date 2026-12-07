import { DownloadPurchaseDocument } from "../../download-document";
import { readInvoiceSettings } from "@/lib/inventory/sales";
import type { InvoiceData } from "@/lib/inventory/invoices";
import { DeliveryParts } from "../../delivery-parts";
import { PurchaseStatus } from "../../purchase-controls";
import { notFound } from "next/navigation";
import { allDocumentMovements } from "@/app/(dashboard)/inventory/_ledger/documents";
import { readInventoryDocuments,readPurchaseDrafts } from "@/lib/inventory/ledger";
import { readPurchases,readPurchaseLines } from "@/lib/inventory/purchases";
import { requireInventoryProject } from "@/app/(dashboard)/inventory/_ledger/page-data";
import { ActionLink,Header,LedgerTable,panelStyle } from "@/app/(dashboard)/inventory/_ledger/ui";
import { formatCurrency,formatDateTime } from "@/lib/utils";

export default async function Page({params}:{params:Promise<{id:string}>}) {
  const {id}=await params;
  await requireInventoryProject(id);
  const [[receipt],[purchase]]=await Promise.all([readInventoryDocuments("receipt",id),readPurchases(id)]);
  if(!receipt)notFound();
  const [lines,[order],settings,purchaseLines]=await Promise.all([allDocumentMovements(id),receipt.order_id?readPurchaseDrafts(receipt.order_id):[],readInvoiceSettings(),purchase?readPurchaseLines(id):[]]);
  const deliveries=order?await readPurchases(null,"","","",null,0,order.id):[];
  const total=purchase?.total??String(lines.reduce((sum,line)=>sum+Number(line.unit_cost)*line.delta,0));
  const pdf:InvoiceData={
    goodsReceipt:true,documentLabel:"Goods receipt",reference:receipt.reference||id.slice(0,8),date:receipt.received_on||receipt.posted_at,
    currency:receipt.currency,customer:receipt.supplier??"Opening stock",warehouse:receipt.warehouse,customerGroup:null,
    status:purchase?.status??"Not applicable",payment:null,subtotal:total,discount:"0",net:total,taxRate:"0",tax:"0",total,
    paid:purchase?.paid??"0",credited:purchase?.credit??"0",refunded:purchase?.refunded??"0",balance:purchase?.balance??"0",change:"0",
    settings:{...settings,footer:""},
    lines:lines.map(line=>({name:line.medicine,lot:line.lot??"",quantity:line.delta,
      unitPrice:line.unit_cost??"0",amount:String(Number(line.unit_cost)*line.delta)})),
  };
  return <main className="space-y-5">
    <Header title={`Goods receipt ${receipt.reference||id.slice(0,8)}`} description={receipt.receipt_mode==="opening"?"Opening stock receipt":"Inventory receipt"}
      actions={<><DownloadPurchaseDocument data={pdf}/><ActionLink href="/purchases/goods-received">Back to receipts</ActionLink>
        {purchase&&<ActionLink primary href={`/purchases/all/${id}`}>Purchase and payments</ActionLink>}</>}/>
    <dl className={`${panelStyle} grid gap-4 !space-y-0 sm:grid-cols-2 lg:grid-cols-3`}>
      <div><dt className="text-sm text-muted-foreground">Warehouse</dt><dd>{receipt.warehouse}</dd></div>
      <div><dt className="text-sm text-muted-foreground">Received date (PKT)</dt><dd>{receipt.received_on||formatDateTime(receipt.posted_at)}</dd></div>
      <div><dt className="text-sm text-muted-foreground">Posted at</dt><dd>{formatDateTime(receipt.posted_at)}</dd></div>
      {receipt.supplier&&<div><dt className="text-sm text-muted-foreground">Supplier / vendor</dt><dd>{receipt.supplier}</dd></div>}
      {receipt.supplier_reference&&<div><dt className="text-sm text-muted-foreground">Supplier invoice or delivery note</dt><dd>{receipt.supplier_reference}</dd></div>}
      {order&&<div><dt className="mb-1 text-sm text-muted-foreground">Purchase order</dt><dd><ActionLink href={`/purchases/orders/${order.id}`}>{order.reference}</ActionLink></dd></div>}
    </dl>
    {purchase&&<div className="flex flex-wrap items-center gap-2"><span className="text-sm text-muted-foreground">Payment</span><PurchaseStatus value={purchase.status}/></div>}
    <LedgerTable title="Received medicines" columns={purchase?["Medicine","Manufacturer lot","Units received","Units returned","Stock status","Unit cost","Line total"]:["Medicine","Manufacturer lot","Units received","Unit cost","Line total"]}
      rows={purchase?purchaseLines.map(line=>[line.name,line.lot||"—",line.units,line.returned,
        <PurchaseStatus key={line.id} value={line.returned>=line.units?"Fully returned":line.returned>0?"Partially returned":"Received"}/>,
        formatCurrency(line.unit_cost,receipt.currency),formatCurrency(Number(line.unit_cost)*line.units,receipt.currency)]):lines.map(line=>[line.medicine,line.lot||"—",line.delta,line.unit_cost===null?"—":formatCurrency(line.unit_cost,receipt.currency),
        line.unit_cost===null?"—":formatCurrency(Number(line.unit_cost)*line.delta,receipt.currency)])}/>
    <dl className={`${panelStyle} flex flex-wrap justify-between gap-3`}>
      <div><dt className="text-sm text-muted-foreground">Units received</dt><dd className="font-semibold">{lines.reduce((n,line)=>n+line.delta,0)}</dd></div>
      {purchase&&<div><dt className="text-sm text-muted-foreground">Grand total</dt><dd className="font-semibold">{formatCurrency(purchase.total,receipt.currency)}</dd></div>}
    </dl>
    {order&&<DeliveryParts order={order} receipts={deliveries}/>}
  </main>;
}
