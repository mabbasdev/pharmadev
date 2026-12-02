import { notFound } from "next/navigation";
import { readBatches } from "@/lib/inventory/ledger";
import { EntityForm } from "../../../_ledger/forms";
import { requireInventoryProject } from "../../../_ledger/page-data";
import { ActionLink,Header } from "../../../_ledger/ui";

export default async function Page({params}:{params:Promise<{id:string}>}) {
  const {id}=await params;
  await requireInventoryProject(id);
  const [batch]=await readBatches(id);
  if(!batch) notFound();
  return <main className="space-y-5"><Header title="Edit Manufacturer Lot" description={batch.medicine+" · "+batch.lot_number}
    actions={<ActionLink href={`/inventory/expiry/${id}`}>Back to lot</ActionLink>}/>
    <EntityForm kind="batch" batch={batch}/></main>;
}
