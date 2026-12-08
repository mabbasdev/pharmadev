import { notFound } from "next/navigation";
import { readTemplates } from "@/lib/inventory/ledger";
import { GroupEditor } from "@/app/(dashboard)/inventory/_ledger/group-forms";
import { readGroupMedicines } from "@/app/(dashboard)/inventory/_ledger/group-data";
import { requireInventoryProject } from "@/app/(dashboard)/inventory/_ledger/page-data";
import { ActionLink,Header } from "@/app/(dashboard)/inventory/_ledger/ui";

export default async function Page({params}:{params:Promise<{id:string}>}) {
  const {id}=await params;
  await requireInventoryProject(id);
  const list=(await readTemplates("group")).find(x=>x.id===id);
  if(!list) notFound();
  const medicines=await readGroupMedicines();
  return <main className="space-y-5"><Header title="Edit medicine list" actions={<ActionLink href="/inventory/batches?view=lists">Back to list</ActionLink>}/>
    <GroupEditor kind="group" medicines={medicines} list={list}/></main>;
}
