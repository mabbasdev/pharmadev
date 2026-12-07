import { notFound } from "next/navigation";
import { readCatalog } from "@/lib/inventory/catalog";
import { readPurchaseDrafts } from "@/lib/inventory/ledger";
import { OrderEntry } from "@/app/(dashboard)/inventory/_ledger/group-forms";
import { requireInventoryProject } from "@/app/(dashboard)/inventory/_ledger/page-data";
import { Header,ActionLink } from "@/app/(dashboard)/inventory/_ledger/ui";

export default async function Page({params}:{params:Promise<{id:string}>}){
  const {id}=await params;await requireInventoryProject(id);
  const [[order],catalog]=await Promise.all([readPurchaseDrafts(id),readCatalog()]);
  if(!order||order.closed_at||(order.receipt_count&&!order.remaining.length))notFound();
  return <main className="space-y-5"><Header title={`Edit ${order.reference}`} description={order.receipt_count?"Amend the remaining order. Received lines retain their unit cost and received quantities.":"Update the draft quantities, unit costs and supplier."}
    actions={<ActionLink href={`/purchases/orders/${id}`}>Back to order</ActionLink>}/>
    <OrderEntry order={order} medicines={catalog.medicines.map(m=>({id:m.id,name:m.name+" · "+m.sku,unit:m.base_unit,search:[m.sku,m.formula,m.barcode,m.category,m.generic_name].join(" "),price:m.purchase_price}))}
      lists={[]} suppliers={catalog.options.filter(o=>o.kind==="supplier")}/>
  </main>;
}
