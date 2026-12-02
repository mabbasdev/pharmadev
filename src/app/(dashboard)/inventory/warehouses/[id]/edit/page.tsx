import { readWarehouses } from "@/lib/inventory/ledger";
import { notFound } from "next/navigation";
import { EntityForm } from "@/app/(dashboard)/inventory/_ledger/forms";
import { requireInventoryProject } from "@/app/(dashboard)/inventory/_ledger/page-data";
import { Header,ActionLink } from "@/app/(dashboard)/inventory/_ledger/ui";
export default async function Page({params}:{params:Promise<{id:string}>}) {
  const {id}=await params;
  await requireInventoryProject(id);
  const found=(await readWarehouses()).find(r=>r.id===id);
  if(!found) notFound();
  return <main className="space-y-5"><Header title="Edit Warehouse" actions={<ActionLink href="/inventory/warehouses">Back to records</ActionLink>}/>
    <EntityForm kind="warehouse" warehouse={found}/></main>;
}
