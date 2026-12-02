import { EntityForm } from "@/app/(dashboard)/inventory/_ledger/forms";
import { requireInventoryProject } from "@/app/(dashboard)/inventory/_ledger/page-data";
import { Header,ActionLink } from "@/app/(dashboard)/inventory/_ledger/ui";
export default async function Page() {
  await requireInventoryProject();
  return <main className="space-y-5"><Header title="New Warehouse" actions={<ActionLink href="/inventory/warehouses">Back to records</ActionLink>}/>
    <EntityForm kind="warehouse"/></main>;
}
