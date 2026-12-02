import { readTemplates } from "@/lib/inventory/ledger";
import { readCatalog } from "@/lib/inventory/catalog";
import { routeFeatureState } from "@/lib/features/definitions";
import { OrderEntry } from "@/app/(dashboard)/inventory/_ledger/group-forms";
import { requireInventoryProject } from "@/app/(dashboard)/inventory/_ledger/page-data";
import { Header,ActionLink } from "@/app/(dashboard)/inventory/_ledger/ui";

export default async function Page({searchParams}:{searchParams:Promise<{group?:string;template?:string}>}) {
  const project=await requireInventoryProject();
  const {group,template}=await searchParams;
  const [groups,templates,catalog]=await Promise.all([
    routeFeatureState("/inventory/batches",project.policies)==="available"?readTemplates("group"):[],
    routeFeatureState("/inventory/templates",project.policies)==="available"?readTemplates():[],
    readCatalog()]);
  return <main className="space-y-5"><Header title="New Purchase Order" description="Use a batch, an order template, or add individual medicines."
    actions={<ActionLink href="/purchases/orders">Back to orders</ActionLink>}/>
    <OrderEntry medicines={catalog.medicines.map(m=>({id:m.id,name:m.name+" · "+m.sku,unit:m.base_unit,price:m.purchase_price}))}
      lists={[...groups,...templates]} selected={group??template} suppliers={catalog.options.filter(o=>o.kind==="supplier")}/></main>;
}
