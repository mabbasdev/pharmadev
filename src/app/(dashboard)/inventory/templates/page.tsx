import { readTemplates } from "@/lib/inventory/ledger";
import { requireInventoryProject } from "../_ledger/page-data";
import { readGroupMedicines } from "../_ledger/group-data";
import GroupList from "../_ledger/group-list";
import { ActionLink,Header } from "../_ledger/ui";

export default async function Page({searchParams}:{searchParams:Promise<{medicine?:string}>}) {
  await requireInventoryProject();
  const {medicine}=await searchParams;
  const [lists,medicines]=await Promise.all([readTemplates("template"),readGroupMedicines(true)]);
  return <main className="space-y-5"><Header title="Order Templates" description="Save a list of medicines and individual quantities for repeat purchase orders."
    actions={<ActionLink href="/inventory/templates/new" primary>New template</ActionLink>}/>
    <GroupList kind="template" lists={lists.filter(l=>!medicine||l.items.some(i=>i.medicineId===medicine))} medicines={medicines}/></main>;
}
