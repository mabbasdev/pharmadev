import { requireStaff } from "@/lib/auth/access";
import { requireInventoryProject } from "../../../inventory/_ledger/page-data";
import { ActionLink,Header } from "../../../inventory/_ledger/ui";
import { SupplierEditor } from "../supplier-editor";
export default async function NewSupplier(){
  await requireStaff();await requireInventoryProject();
  return <main className="mx-auto max-w-4xl space-y-5">
    <Header title="Add supplier" actions={<ActionLink href="/purchases/suppliers">Suppliers</ActionLink>}/>
    <SupplierEditor/>
  </main>;
}
