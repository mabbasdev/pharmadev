import { GroupEditor } from "@/app/(dashboard)/inventory/_ledger/group-forms";
import { nextMedicineListNumber, readGroupMedicines } from "@/app/(dashboard)/inventory/_ledger/group-data";
import { requireInventoryProject } from "@/app/(dashboard)/inventory/_ledger/page-data";
import { ActionLink,Header } from "@/app/(dashboard)/inventory/_ledger/ui";

export default async function Page() {
  await requireInventoryProject();
  const [medicines, nextNumber] = await Promise.all([readGroupMedicines(), nextMedicineListNumber()]);
  return <main className="space-y-5"><Header title="New medicine list" actions={<ActionLink href="/inventory/batches?view=lists">Back to list</ActionLink>}/>
    <GroupEditor kind="group" medicines={medicines} nextNumber={nextNumber} /></main>;
}
