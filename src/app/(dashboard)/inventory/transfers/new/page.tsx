import { randomUUID } from "node:crypto";
import { routeFeatureState } from "@/lib/features/definitions";
import { readWarehouses,readTemplates } from "@/lib/inventory/ledger";
import { readWarehouseStock } from "@/lib/inventory/warehouse-stock";
import { readCatalog } from "@/lib/inventory/catalog";
import { requireInventoryProject } from "../../_ledger/page-data";
import { ActionLink,Header } from "../../_ledger/ui";
import ShipmentForm from "../shipment-form";

export default async function Page({searchParams}:{searchParams:Promise<{group?:string;source?:string}>}) {
  const project=await requireInventoryProject();
  const {group,source}=await searchParams;
  const [warehouses,stock,catalog,groups]=await Promise.all([readWarehouses(),readWarehouseStock(),readCatalog(),
    group&&routeFeatureState("/inventory/batches",project.policies)==="available"?readTemplates("group"):[]]);
  const batch=groups.find(g=>g.id===group);
  return <main className="space-y-5"><Header title="New Warehouse Shipment" description="Choose a source warehouse, add medicines and submit for approval."
    actions={<ActionLink href="/inventory/transfers">Back to shipments</ActionLink>}/>
    <ShipmentForm warehouses={warehouses} medicines={catalog.medicines.filter(m=>m.status==="active").map(m=>({
      id:m.id,name:m.name,sku:m.sku,formula:m.formula??"",barcode:m.barcode??"",unit:m.base_unit,
    }))} balances={stock.quantities} reference={`SHP-${randomUUID().slice(0,13).replace("-","").toUpperCase()}`}
      initialSource={source} initialBatch={batch}/></main>;
}
