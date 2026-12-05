import { localDay } from "@/lib/business-period";
import { notFound } from "next/navigation";
import { readGoodsReceiptDrafts } from "@/lib/inventory/purchases";
import { formatCurrency } from "@/lib/utils";
import { requireInventoryProject } from "@/app/(dashboard)/inventory/_ledger/page-data";
import { ActionLink,Header,LedgerTable,panelStyle } from "@/app/(dashboard)/inventory/_ledger/ui";
import { ReceiptDraftControls } from "./receipt-draft-controls";

export default async function Page({params}:{params:Promise<{id:string}>}){
  const {id}=await params;
  const project=await requireInventoryProject(id);
  const [draft]=await readGoodsReceiptDrafts(id);
  if(!draft)notFound();
  const money=(amount:string)=>formatCurrency(amount,project.currency);
  return <main className="space-y-5">
    <Header title={draft.reference||"Goods receipt draft"} description="Unreceived · No payments recorded"
      actions={<ActionLink href="/purchases/goods-received">Back to goods received</ActionLink>}/>
    <section className={panelStyle}>
      <dl className="grid gap-4 sm:grid-cols-3">
        <div><dt className="text-sm text-muted-foreground">Warehouse</dt><dd>{draft.warehouse??"—"}</dd></div>
        <div><dt className="text-sm text-muted-foreground">Supplier or vendor</dt><dd>{draft.supplier??(draft.mode==="opening"?"Opening stock":"—")}</dd></div>
        <div><dt className="text-sm text-muted-foreground">Purchase order</dt><dd>{draft.order_id?<ActionLink href={`/purchases/orders/${draft.order_id}`}>{draft.order_reference??"View order"}</ActionLink>:"—"}</dd></div>
      </dl>
      <LedgerTable title="Draft receipt items" columns={["Medicine","SKU","Units","Unit cost","Lot","Expiry (PKT)"]}
        rows={draft.items.map(item=>[item.name,item.sku??"—",item.quantity,money(item.unitCost),item.lot||"—",
          [item.expiresOn,item.expiresTime].filter(Boolean).join(" ")||"—"])}/>
      <p className="font-semibold">{draft.units} units · {money(draft.total)}</p>
      <ReceiptDraftControls id={id} today={localDay()}/>
    </section>
  </main>;
}
