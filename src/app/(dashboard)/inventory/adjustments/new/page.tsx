import { readWarehouses,readLayers } from "@/lib/inventory/ledger";
import { MovementForm } from "../../_ledger/forms";
import { requireInventoryProject } from "../../_ledger/page-data";
import { Header,ActionLink } from "../../_ledger/ui";
export default async function Page({searchParams}:{searchParams:Promise<{batch?:string;medicine?:string}>}) {
  await requireInventoryProject();
  const [warehouses,layers]=await Promise.all([readWarehouses(),readLayers()]);
  return <main className="space-y-5"><Header title="New Stock Adjustment" actions={<ActionLink href="/inventory/adjustments">Back to records</ActionLink>}/>
    <MovementForm mode="adjustment" warehouses={warehouses} layers={layers} initialBatch={(await searchParams).batch} initialMedicine={(await searchParams).medicine}/></main>;
}
