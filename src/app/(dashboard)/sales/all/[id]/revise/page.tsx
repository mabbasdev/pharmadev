import { requireStaff } from "@/lib/auth/access";
import { notFound } from "next/navigation";
import { developmentConnection } from "@/lib/db/development";
import { readCurrentMedicines } from "@/lib/inventory/catalog";
import { requireInventoryProject } from "../../../../inventory/_ledger/page-data";
import { ActionLink,Header } from "../../../../inventory/_ledger/ui";
import { RevisionForm,type RevisionLine } from "./revision-form";

export default async function Page({params}:{params:Promise<{id:string}>}) {
  await requireStaff();
  const {id}=await params;await requireInventoryProject(id);
  const {sql,distributor}=developmentConnection();
  const [[sale],medicines]=await Promise.all([
    sql`SELECT i.details::text,n.invoice_number,(a.total-a.paid)::text AS balance,i.currency
      FROM inventory_documents i JOIN distributors d ON d.id=i.distributor_id
      JOIN sale_invoice_numbers n ON n.sale_id=i.id JOIN pos_adjusted_accounts a ON a.id=i.id
      JOIN sale_fulfillment_status f ON f.sale_id=i.id
      WHERE d.code=${distributor} AND i.id=${id} AND n.archived_at IS NULL AND a.total>a.paid AND a.refunds=0
        AND f.status IN('pending','collection','walk_in') AND NOT EXISTS(SELECT 1 FROM sale_reversals r WHERE r.sale_id=i.id)`,
    readCurrentMedicines(),
  ]);
  if(!sale)notFound();
  const details=JSON.parse(sale.details) as {items:RevisionLine[];discount?:number;taxRate?:number};
  return <main className="max-w-4xl space-y-5">
    <Header title={`Revise ${sale.invoice_number}`} description="Adjust the order and issue a replacement invoice. Collected payments carry forward to the replacement."
      actions={<ActionLink href={`/sales/all/${id}`}>Back to sale</ActionLink>}/>
    <RevisionForm id={id} balance={sale.balance} items={details.items} discount={details.discount??0} taxRate={details.taxRate??0}
      medicines={medicines.filter(row=>row.status==="active").map(row=>({id:row.id,label:`${row.name} · ${row.sku}`}))}/>
  </main>;
}
