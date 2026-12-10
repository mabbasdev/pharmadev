import { notFound } from "next/navigation";
import { readCustomerProfile } from "@/lib/reporting/data";
import { readCustomerDirectory } from "@/lib/inventory/shop";
import { requireInventoryProject } from "../../../../inventory/_ledger/page-data";
import { ActionLink, Header } from "../../../../inventory/_ledger/ui";
import { CustomerEditor } from "../../../_directory/customer-editor";

export default async function EditCustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireInventoryProject(id);
  const customer = await readCustomerProfile(id);
  if (!customer || customer.archived_at || customer.deleted_at) notFound();
  const { groups } = await readCustomerDirectory();
  return <main className="mx-auto w-full max-w-4xl space-y-5">
    <Header title="Edit customer" description={customer.name}
      actions={<ActionLink href={`/customers/all/${id}`}>Back to customer</ActionLink>}/>
    <CustomerEditor key={id} groups={groups} customer={customer}/>
  </main>;
}
