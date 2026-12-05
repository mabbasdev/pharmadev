import Link from "@/components/ui/feature-link";
import { readMedicineSupply } from "@/lib/inventory/medicine-supply";
import { formatCurrency,formatDateTime } from "@/lib/utils";
import { LedgerTable,panelStyle } from "../_ledger/ui";

export async function MedicineSupply({id,currency,expiryEnabled}:{id:string;currency:string;expiryEnabled:boolean}){
  const cost=await readMedicineSupply(id);
  const money=(value:string|null)=>value===null?"Unknown":formatCurrency(value,currency);
  function receipt(id:string,reference:string){
    return <Link key="receipt" href={`/purchases/goods-received/${id}`} className="text-primary hover:underline">
      {reference||"Open receipt"}
    </Link>;
  }
  return <section id="supply" className="min-w-0 scroll-mt-6 space-y-4">
    <div>
      <h2 className="text-lg font-semibold">Suppliers, receipts and stock costs</h2>
      <p className="text-sm text-muted-foreground">Receipt prices are the actual costs paid or owed for each delivery. The catalogue reference price is used when preparing new orders.</p>
    </div>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {[
        ["Gross purchases",money(cost.gross),`${cost.purchased} units received`],
        ["Purchase credits",money(cost.credit),`${cost.returned} units returned or revoked`],
        ["Net purchase cost",money(cost.net),"Gross purchases less credits"],
        ["Stock on hand at cost",money(cost.on_hand_cost),`${cost.on_hand} units · ${cost.saleable} saleable, worth ${money(cost.saleable_cost)}`],
      ].map(([label,value,hint])=><section key={label} className="rounded-xl border bg-card p-4">
        <h3 className="text-sm text-muted-foreground">{label}</h3><p className="my-1 text-lg font-semibold">{value}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </section>)}
    </div>
    <section className={panelStyle}>
      <h3 className="font-semibold">Purchase receipt history</h3>
      <LedgerTable title="Purchase receipt history" columns={["Receipt","Posted","Supplier or vendor","Receiving warehouse","Received","Unit cost","Gross cost","Returned","Credit","Net cost"]}
        rows={cost.receipts.map(r=>[
          receipt(r.id,r.reference),formatDateTime(r.date),
          <div key="vendor">{r.supplier}<p className="text-xs text-muted-foreground">{r.source}</p></div>,
          `${r.warehouse} (${r.warehouse_code})`,r.units,money(r.unit_cost),money(r.gross),r.returned,money(r.credit),money(r.net),
        ])}/>
    </section>
    <section className={panelStyle}>
      <h3 className="font-semibold">Current stock by source and warehouse</h3>
      {Number(cost.unknown_quantity)>0&&<p className="text-sm text-muted-foreground">{cost.unknown_quantity} units have an unknown acquisition cost.</p>}
      {Number(cost.legacy_quantity)>0&&<p className="text-sm text-muted-foreground">{cost.legacy_quantity} legacy units await reconciliation into the stock ledger.</p>}
      <LedgerTable title="Current stock by source and warehouse" columns={["Warehouse","Original source","Document","Lot","On hand","Saleable","Unit cost","On-hand cost",...(expiryEnabled?["Actions"]:[])]}
        rows={cost.stock.map(s=>[
          `${s.warehouse} (${s.warehouse_code})`,
          <div key="source">{s.supplier}<p className="text-xs text-muted-foreground">{s.source}</p></div>,
          s.source==="Stock adjustment"?s.receipt_reference:receipt(s.receipt_id,s.receipt_reference),
          s.lot&&expiryEnabled?<Link key="lot" href={`/inventory/expiry/${s.batch_id}`} className="text-primary hover:underline">{s.lot}</Link>:s.lot??"Unbatched",
          s.quantity,s.saleable,money(s.unit_cost),money(s.value),
          ...(expiryEnabled?[<Link key="assign" className="text-primary hover:underline" href={`/inventory/expiry/assign?layer=${s.id}&warehouse=${s.warehouse_id}`}>Assign expiry</Link>]:[]),
        ])}/>
    </section>
  </section>;
}
