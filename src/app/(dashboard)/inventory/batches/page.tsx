import { readTemplates } from "@/lib/inventory/ledger";
import { requireInventoryProject } from "../_ledger/page-data";
import { readGroupMedicines } from "../_ledger/group-data";
import GroupList from "../_ledger/group-list";
import { ActionLink,Header } from "../_ledger/ui";

export default async function Page({searchParams}:{searchParams:Promise<{medicine?:string}>}) {
  await requireInventoryProject();
  const {medicine}=await searchParams;
  const [lists,medicines]=await Promise.all([readTemplates("group"),readGroupMedicines(true)]);
  return <main className="space-y-5"><Header title="Medicine Batches" description="Save a list of medicines and individual quantities for repeat orders or warehouse shipments."
    actions={<ActionLink href="/inventory/batches/new" primary>New batch</ActionLink>}/>
    <GroupList kind="group" lists={lists.filter(l=>!medicine||l.items.some(i=>i.medicineId===medicine))} medicines={medicines}/></main>;
}
