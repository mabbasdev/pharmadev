import { notFound } from "next/navigation";
import { readTemplates } from "@/lib/inventory/ledger";
import { GroupEditor } from "@/app/(dashboard)/inventory/_ledger/group-forms";
import { readGroupMedicines } from "@/app/(dashboard)/inventory/_ledger/group-data";
import { requireInventoryProject } from "@/app/(dashboard)/inventory/_ledger/page-data";
import { ActionLink,Header } from "@/app/(dashboard)/inventory/_ledger/ui";

export default async function Page({params}:{params:Promise<{id:string}>}) {
  const {id}=await params;
  await requireInventoryProject(id);
  const list=(await readTemplates("template")).find(x=>x.id===id);
  if(!list) notFound();
  const medicines=await readGroupMedicines();
  return <main className="space-y-5"><Header title="Edit Order Template" actions={<ActionLink href="/inventory/templates">Back to list</ActionLink>}/>
    <GroupEditor kind="template" medicines={medicines} list={list}/></main>;
}
