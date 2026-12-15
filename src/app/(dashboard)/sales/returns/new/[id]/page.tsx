import { notFound } from "next/navigation";
import { readRefundableLines } from "@/lib/inventory/sales";
import { readInventoryDocuments } from "@/lib/inventory/ledger";
import { requireInventoryProject } from "../../../../inventory/_ledger/page-data";
import { Header, ActionLink } from "../../../../inventory/_ledger/ui";
import { RefundForm } from "../../refund-form";

export default async function Page({params}:{params:Promise<{id:string}>}) {
  const {id}=await params;
  await requireInventoryProject(id);
  const [[sale],lines]=await Promise.all([readInventoryDocuments("sale",id),readRefundableLines(id)]);
  if(!sale||sale.archived_at)notFound();
  return <main className="max-w-5xl space-y-5">
    <Header title="Issue item refund" description={sale.reference} actions={<ActionLink href={`/sales/all/${id}`}>Back to sale</ActionLink>}/>
    <RefundForm id={id} currency={sale.currency} lines={lines} originalNet={sale.net??"0"} originalTax={sale.tax??"0"} balance={sale.balance??"0"}/>
  </main>;
}
