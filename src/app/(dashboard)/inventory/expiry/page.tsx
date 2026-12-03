import { readBatches,readWarehouses } from "@/lib/inventory/ledger";
import { readExpirySettings } from "@/lib/inventory/notifications";
import { formatExpiryCutoff,lotExpiryStatus,expiryLevels } from "@/lib/inventory/expiry";
import { requireInventoryProject } from "../_ledger/page-data";
import { ActionLink,Header,LedgerTable } from "../_ledger/ui";
import { CatalogSelect } from "../medicines/catalog-fields";
import { SearchInput } from "@/components/ui/search-input";
import { Button } from "@/components/ui/button";
import { z } from "zod";

export default async function Page({searchParams}:{searchParams:Promise<{status?:string;q?:string;warehouse?:string}>}) {
  await requireInventoryProject();
  const search=await searchParams;
  const warehouse=z.uuid().safeParse(search.warehouse).data;
  const q=typeof search.q==="string"?search.q.slice(0,160):"";
  const [lots,settings,warehouses]=await Promise.all([readBatches(undefined,undefined,warehouse),readExpirySettings(),readWarehouses()]);
  const batches=lots.filter(lot=>(Number(lot.physical)>0||Number(lot.in_transit)>0)&&[lot.medicine,lot.sku,lot.lot_number].some(value=>value.toLowerCase().includes(q.trim().toLowerCase()))).map(lot=>({...lot,expiry:lotExpiryStatus(lot.expiry_cutoff,settings.lead_minutes)}));
  const status=typeof search.status==="string"&&Object.hasOwn(expiryLevels,search.status)?search.status:"all";
  return <main className="space-y-5">
    <Header title="Expiry Management" description="Track dated lots with stock on hand or in transit. Expired lots are excluded from POS." actions={<ActionLink primary href="/inventory/expiry/assign">Assign expiry</ActionLink>}/>
    <div className="grid gap-3 grid-cols-2 xl:grid-cols-4">{Object.entries(expiryLevels).map(([key,level])=><section key={key} className="rounded-xl border bg-card p-4">
      <p className={`inline-block rounded-full px-2 py-1 text-xs font-semibold ${level.tone}`}>{level.label}</p>
      <p className="mt-2 text-xl font-bold">{batches.filter(batch=>batch.expiry.level===key).length}</p>
    </section>)}</div>
    <form className="flex flex-wrap gap-3 rounded-xl border bg-card p-4">
      <SearchInput className="min-w-48 flex-1" name="q" placeholder="Search by medicine, SKU, or lot" defaultValue={q}/>
      <CatalogSelect label="Warehouse" name="warehouse" defaultValue={warehouse??"all"} items={[{value:"all",label:"All warehouses"},...warehouses.map(w=>({value:w.id,label:w.name}))]}/>
      <CatalogSelect label="Expiry status" name="status" defaultValue={status} items={[{value:"all",label:"All expiry statuses"},...Object.entries(expiryLevels).map(([value,item])=>({value,label:item.label}))]}/>
      <Button>Apply filters</Button>
    </form>
    <LedgerTable title="Batch expiry" columns={["Expiry","Status","Medicine","Lot","On hand","Saleable","In transit","Details"]}
      rows={batches.filter(batch=>status==="all"||batch.expiry.level===status).map(batch=>[formatExpiryCutoff(batch.expiry_cutoff),
        <span key="status" className={`rounded-full px-2 py-1 text-xs font-semibold ${batch.expiry.tone}`}>{batch.expiry.message}</span>,
        batch.medicine,batch.lot_number,batch.physical,batch.saleable,batch.in_transit,
        <div key={batch.id} className="flex gap-2"><ActionLink href={`/inventory/expiry/${batch.id}`}>View lot</ActionLink>
          {Number(batch.physical)>0&&<ActionLink href={`/inventory/expiry/assign?lot=${batch.id}`}>Reassign units</ActionLink>}</div>])}/>
  </main>;
}
