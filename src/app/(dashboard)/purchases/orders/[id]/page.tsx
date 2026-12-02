import { notFound } from "next/navigation";
import { readPurchaseDrafts } from "@/lib/inventory/ledger";
import { readCatalog } from "@/lib/inventory/catalog";
import { itemTotal } from "@/lib/inventory/group-pricing";
import { formatCurrency,formatDateTime } from "@/lib/utils";
import { PrintInvoice } from "@/app/(dashboard)/inventory/_ledger/print";
import { requireInventoryProject } from "@/app/(dashboard)/inventory/_ledger/page-data";
import { ActionLink,Header,LedgerTable } from "@/app/(dashboard)/inventory/_ledger/ui";

export default async function Page({params}:{params:Promise<{id:string}>}) {
  const {id}=await params; await requireInventoryProject(id);
  const [[order],catalog]=await Promise.all([readPurchaseDrafts(id),readCatalog(undefined,true)]);
  if(!order) notFound();
  const money=(amount:string|null)=>amount===null?"—":formatCurrency(amount,order.currency);
  return <main className="space-y-5"><Header title={order.reference} description={`Purchase order · ${order.supplier} · ${formatDateTime(order.created_at)}`}/>
    <div className="flex flex-wrap gap-2 print:hidden"><ActionLink href="/purchases/orders">Back to orders</ActionLink>
      <PrintInvoice label="Print purchase order"/>{order.remaining.length>0 && <ActionLink href={`/purchases/goods-received/new?order=${id}`} primary>Receive items</ActionLink>}</div>
    {order.group_code && <p className="rounded-lg bg-primary/8 p-3 text-sm"><strong>Batch {order.group_code}</strong>{order.group_name ? ` · ${order.group_name}` : ""}</p>}
    <LedgerTable title="Purchase order lines" columns={["Medicine","SKU","Unit","Quantity","Price per unit","Line total","Remaining"]}
      rows={order.items.map(i=>{
        const m=catalog.medicines.find(m=>m.id===i.medicineId);
        return [i.medicineName??m?.name??i.medicineId,i.sku??m?.sku??"—",i.unit??m?.base_unit??"—",
          i.quantity,money(i.unitPrice??null),money(itemTotal([i])),order.remaining.find(r=>r.medicineId===i.medicineId)?.quantity??0];
      })}/>
    <p className="text-right font-semibold">Order total {money(itemTotal(order.items))}</p>
  </main>;
}
