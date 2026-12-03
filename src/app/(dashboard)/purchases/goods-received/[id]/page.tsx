import { DocumentDetail } from "@/app/(dashboard)/inventory/_ledger/documents";
import { readPurchases } from "@/lib/inventory/purchases";
import { requireInventoryProject } from "@/app/(dashboard)/inventory/_ledger/page-data";
import { ActionLink } from "@/app/(dashboard)/inventory/_ledger/ui";

export const dynamic = "force-dynamic";
export default async function Page({params}:{params:Promise<{id:string}>}) {
  const {id}=await params;
  await requireInventoryProject(id);
  const [purchase]=await readPurchases(id);
  return <>
    {purchase&&<div className="mb-4 flex justify-end print:hidden"><ActionLink href={`/purchases/all/${id}`}>Purchase and payment details</ActionLink></div>}
    <DocumentDetail id={id} path="/purchases/goods-received" kinds={["receipt"]}/>
  </>;
}
