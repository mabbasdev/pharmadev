import { readLayers,readWarehouses } from "@/lib/inventory/ledger";
import { requireInventoryProject } from "../../_ledger/page-data";
import { Header,ActionLink } from "../../_ledger/ui";
import { AssignExpiryForm } from "./form";

export default async function Page({searchParams}:{searchParams:Promise<{lot?:string}>}){
  await requireInventoryProject();
  const search=await searchParams;
  const [warehouses,layers]=await Promise.all([readWarehouses(),readLayers()]);
  const initial=layers.find(layer=>layer.batch_id===search.lot&&Number(layer.quantity)>0&&warehouses.some(w=>w.id===layer.warehouse_id&&w.active));
  return <main className="space-y-5"><Header title="Assign Stock Expiry" description="Choose quantities from one warehouse. Each row can have its own expiry date and time."
    actions={<ActionLink href="/inventory/expiry">Back to expiry</ActionLink>}/>
    <AssignExpiryForm warehouses={warehouses.filter(w=>w.active)} layers={layers.filter(l=>Number(l.quantity)>0)} initial={initial}/>
  </main>;
}
