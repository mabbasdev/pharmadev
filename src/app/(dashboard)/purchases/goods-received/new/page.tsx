import { notFound } from "next/navigation";
import { z } from "zod";
import { readWarehouses,readTemplates,readPurchaseDrafts } from "@/lib/inventory/ledger";
import { readCatalog } from "@/lib/inventory/catalog";
import { routeFeatureState } from "@/lib/features/definitions";
import { ReceiptForm } from "@/app/(dashboard)/inventory/_ledger/forms";
import { requireInventoryProject } from "@/app/(dashboard)/inventory/_ledger/page-data";
import { Header,ActionLink } from "@/app/(dashboard)/inventory/_ledger/ui";
export default async function Page({searchParams}:{searchParams:Promise<{order?:string}>}) {
  const project=await requireInventoryProject();
  const {order}=await searchParams;
  if(order && (!z.uuid().safeParse(order).success || routeFeatureState("/purchases/orders",project.policies)!=="available")) notFound();
  const [warehouseData,catalog,templates,orders]=await Promise.all([readWarehouses(),readCatalog(),
    routeFeatureState("/inventory/templates",project.policies)==="available" ? readTemplates() : [], order ? readPurchaseDrafts(order) : []]);
  if(order && (!orders[0]?.remaining.length||orders[0].closed_at)) notFound();
  return <main className="space-y-5"><Header title="New Goods Receipt" actions={<ActionLink href="/purchases/goods-received">Back to receipts</ActionLink>}/>
    <ReceiptForm medicines={catalog.medicines.map(m=>({id:m.id,name:m.name+" · "+m.sku+" · "+m.base_unit}))} suppliers={catalog.options.filter(o=>o.kind==="supplier")} warehouses={warehouseData} templates={templates} order={orders[0]}/></main>;
}
