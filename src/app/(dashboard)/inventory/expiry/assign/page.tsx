import { readBatches,readLayers,readWarehouses } from "@/lib/inventory/ledger";
import { requireInventoryProject } from "../../_ledger/page-data";
import { Header,ActionLink } from "../../_ledger/ui";
import { AssignExpiryForm } from "./form";

export default async function Page({searchParams}:{searchParams:Promise<{lot?:string;layer?:string;warehouse?:string}>}){
  const project=await requireInventoryProject();
  const search=await searchParams;
  const [warehouses,layers,lots]=await Promise.all([readWarehouses(),readLayers(),readBatches()]);
  const initial=layers.find(layer=>(search.layer?layer.id===search.layer&&layer.warehouse_id===search.warehouse:layer.batch_id===search.lot)
    &&Number(layer.quantity)>0&&warehouses.some(w=>w.id===layer.warehouse_id&&w.active));
  return <main className="space-y-5"><Header title="Assign Stock Expiry" description="Choose quantities from one warehouse. Each row can have its own expiry date and time."
    actions={<ActionLink href="/inventory/expiry">Back to expiry</ActionLink>}/>
    {search.layer&&!initial&&<p className="rounded-lg border border-border bg-card p-3 text-sm">That stock layer is no longer available at the selected warehouse. Choose a current source below.</p>}
    <AssignExpiryForm currency={project.currency} warehouses={warehouses.filter(w=>w.active)} layers={layers.filter(l=>Number(l.quantity)>0)} lots={lots.filter(lot=>new Date(lot.expiry_cutoff).getTime()>Date.now())} initial={initial}/>
  </main>;
}
