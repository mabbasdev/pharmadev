import { readCustomerDirectory } from "@/lib/inventory/shop";
import { requireInventoryProject } from "../../../inventory/_ledger/page-data";
import { ActionLink, Header } from "../../../inventory/_ledger/ui";
import { CustomerEditor } from "../../_directory/customer-editor";

export default async function NewCustomerPage() {
  await requireInventoryProject();
  const { groups } = await readCustomerDirectory();
  return <main className="mx-auto w-full max-w-4xl space-y-5">
    <Header title="Add customer" description="Create an individual or pharmacy account for sales and delivery."
      actions={<ActionLink href="/customers/all">Back to customers</ActionLink>}/>
    <CustomerEditor groups={groups}/>
  </main>;
}
