import { notFound } from "next/navigation";
import { requireInventoryProject } from "../../_ledger/page-data";
import { readGroupMedicines } from "../../_ledger/group-data";
import { readTemplates } from "@/lib/inventory/ledger";
import { formatCurrency } from "@/lib/utils";
import { itemTotal } from "@/lib/inventory/group-pricing";
import { ActionLink,Header,LedgerTable } from "../../_ledger/ui";

export default async function Page({params}:{params:Promise<{id:string}>}){
  const {id}=await params;
  const project=await requireInventoryProject(id);
  const [groups,medicines]=await Promise.all([readTemplates("group"),readGroupMedicines(true)]);
  const group=groups.find(g=>g.id===id);
  if(!group) notFound();
  const money=(n:string|null)=>n===null?"—":formatCurrency(n,project.currency);
  return <main className="space-y-5"><Header title={group.name} description={group.group_code??""} actions={<>
    <ActionLink href="/inventory/batches?view=lists">Back to batches</ActionLink><ActionLink href={`/inventory/batches/${id}/edit`}>Edit batch</ActionLink>
    <ActionLink href={`/inventory/transfers/new?group=${id}`}>Ship batch</ActionLink>
    <ActionLink href={`/purchases/orders/new?group=${id}`} primary>Create order</ActionLink></>}/>
    <LedgerTable title="Batch medicines" columns={["Medicine","Quantity","Price per unit","Line total"]} rows={group.items.map(i=>{
      const m=medicines.find(m=>m.id===i.medicineId);
      return [m?.name??i.medicineId,`${i.quantity} ${m?.unit??""}`,money(i.unitPrice??null),money(itemTotal([i]))];
    })}/>
    <p className="text-right font-semibold">Batch total {money(itemTotal(group.items))}</p>
  </main>;
}
