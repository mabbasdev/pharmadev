import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth/access";
import { readSupplierProfile } from "@/lib/inventory/suppliers";
import { requireInventoryProject } from "../../../../inventory/_ledger/page-data";
import { ActionLink,Header } from "../../../../inventory/_ledger/ui";
import { SupplierEditor } from "../../supplier-editor";
export default async function EditSupplier({params}:{params:Promise<{id:string}>}){
  await requireStaff();const {id}=await params;await requireInventoryProject(id);
  const supplier=await readSupplierProfile(id);
  if(!supplier)notFound();
  return <main className="mx-auto max-w-4xl space-y-5">
    <Header title={`Edit ${supplier.name}`} actions={<ActionLink href={`/purchases/suppliers/${id}`}>Supplier profile</ActionLink>}/>
    <SupplierEditor supplier={supplier}/>
  </main>;
}
