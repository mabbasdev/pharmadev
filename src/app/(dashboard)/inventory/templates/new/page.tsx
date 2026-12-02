import { GroupEditor } from "@/app/(dashboard)/inventory/_ledger/group-forms";
import { readGroupMedicines } from "@/app/(dashboard)/inventory/_ledger/group-data";
import { requireInventoryProject } from "@/app/(dashboard)/inventory/_ledger/page-data";
import { ActionLink,Header } from "@/app/(dashboard)/inventory/_ledger/ui";

export default async function Page() {
  await requireInventoryProject();
  const medicines=await readGroupMedicines();
  return <main className="space-y-5"><Header title="New Order Template" actions={<ActionLink href="/inventory/templates">Back to list</ActionLink>}/>
    <GroupEditor kind="template" medicines={medicines} /></main>;
}
