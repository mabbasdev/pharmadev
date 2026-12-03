import { readBatches } from "@/lib/inventory/ledger";
import { readExpirySettings } from "@/lib/inventory/notifications";
import { formatExpiryCutoff,lotExpiryStatus,expiryLevels } from "@/lib/inventory/expiry";
import { requireInventoryProject } from "../_ledger/page-data";
import { ActionLink,Header,LedgerTable } from "../_ledger/ui";
import { ExpiryFilter } from "./expiry-filter";

export default async function Page({searchParams}:{searchParams:Promise<{status?:string}>}) {
  await requireInventoryProject();
  const [lots,settings,search]=await Promise.all([readBatches(),readExpirySettings(),searchParams]);
  const batches=lots.filter(lot=>Number(lot.physical)>0||Number(lot.in_transit)>0).map(lot=>({...lot,expiry:lotExpiryStatus(lot.expiry_cutoff,settings.lead_minutes)}));
  const status=typeof search.status==="string"&&Object.hasOwn(expiryLevels,search.status)?search.status:"all";
  return <main className="space-y-5">
    <Header title="Expiry Management" description="Track dated lots with stock on hand or in transit. Expired lots are excluded from POS."/>
    <div className="grid gap-3 grid-cols-2 xl:grid-cols-4">{Object.entries(expiryLevels).map(([key,level])=><section key={key} className="rounded-xl border bg-card p-4">
      <p className={`inline-block rounded-full px-2 py-1 text-xs font-semibold ${level.tone}`}>{level.label}</p>
      <p className="mt-2 text-xl font-bold">{batches.filter(batch=>batch.expiry.level===key).length}</p>
    </section>)}</div>
    <ExpiryFilter status={status}/>
    <LedgerTable title="Batch expiry" columns={["Expiry","Status","Medicine","Lot","On hand","Saleable","In transit","Details"]}
      rows={batches.filter(batch=>status==="all"||batch.expiry.level===status).map(batch=>[formatExpiryCutoff(batch.expiry_cutoff),
        <span key="status" className={`rounded-full px-2 py-1 text-xs font-semibold ${batch.expiry.tone}`}>{batch.expiry.message}</span>,
        batch.medicine,batch.lot_number,batch.physical,batch.saleable,batch.in_transit,
        <ActionLink key={batch.id} href={`/inventory/expiry/${batch.id}`}>View lot</ActionLink>])}/>
  </main>;
}
