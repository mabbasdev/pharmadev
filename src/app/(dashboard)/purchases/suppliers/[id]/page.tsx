import { notFound } from "next/navigation";
import Link from "@/components/ui/feature-link";
import { readPurchases,readSuppliers } from "@/lib/inventory/purchases";
import { formatCurrency,formatDateTime } from "@/lib/utils";
import { requireInventoryProject,pageOffset } from "../../../inventory/_ledger/page-data";
import { ActionLink,Header,LedgerTable } from "../../../inventory/_ledger/ui";
import { PurchaseStatus } from "../../purchase-controls";

export default async function Page({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{page?:string}>}){
  const {id}=await params;await requireInventoryProject(id);
  const offset=pageOffset((await searchParams).page);
  const [[supplier],purchases]=await Promise.all([readSuppliers(id),readPurchases(null,"","","",id,offset)]);
  if(!supplier)notFound();
  return <main className="space-y-5"><Header title={supplier.name} description={`${supplier.purchases} posted purchases · ${supplier.units} units originally received`}
    actions={<ActionLink href="/purchases/suppliers">Back to suppliers</ActionLink>}/>
    <LedgerTable title="Supplier purchase history" columns={["Purchase","Warehouse","Received","Units originally received","Gross","Credits","Balance","Status"]}
      rows={purchases.slice(0,50).map(p=>[<Link key="purchase" className="font-semibold text-primary hover:underline" href={`/purchases/all/${p.id}`}>{p.reference}</Link>,
        p.warehouse,formatDateTime(p.posted_at),p.units,formatCurrency(p.total,p.currency),formatCurrency(p.credit,p.currency),formatCurrency(p.balance,p.currency),<PurchaseStatus key="status" value={p.status}/>])}/>
    <div className="flex gap-2">{offset>0&&<ActionLink href={`?page=${offset/50}`}>Previous</ActionLink>}
      {purchases.length>50&&<ActionLink href={`?page=${offset/50+2}`}>Next</ActionLink>}</div>
  </main>;
}
