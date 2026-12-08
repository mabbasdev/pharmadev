import { developmentConnection } from "@/lib/db/development";
import { routeFeatureState } from "@/lib/features/definitions";
import { readBatches,readTemplates,readWarehouses } from "@/lib/inventory/ledger";
import { requireInventoryProject } from "../_ledger/page-data";
import { readGroupMedicines } from "../_ledger/group-data";
import GroupList from "../_ledger/group-list";
import { ActionLink,Header } from "../_ledger/ui";
import { LotManager } from "./lot-manager";

export default async function Page({searchParams}:{searchParams:Promise<{medicine?:string;view?:string}>}) {
  const project=await requireInventoryProject();
  const {medicine,view}=await searchParams;
  if(view==="lists"){
    const [lists,medicines]=await Promise.all([readTemplates("group"),readGroupMedicines(true)]);
    return <main className="space-y-5">
      <Header title="Saved medicine lists" description="Reuse medicine quantities on purchase orders and warehouse shipments."
        actions={<><ActionLink href="/inventory/batches">Lot Management</ActionLink><ActionLink href="/inventory/batches/new" primary>New list</ActionLink></>}/>
      <GroupList kind="group" lists={lists.filter(list=>!medicine||list.items.some(item=>item.medicineId===medicine))} medicines={medicines}/>
    </main>;
  }

  const connection=developmentConnection();
  const [lots,warehouses,versions]=await Promise.all([
    readBatches(undefined,connection),
    readWarehouses(),
    connection.sql`SELECT b.id,lot_inventory_version(d.id,b.id) AS stock_version FROM inventory_batches b
      JOIN distributors d ON d.id=b.distributor_id WHERE d.code=${connection.distributor} AND NOT b.unbatched`,
  ]);
  const versionByLot=new Map(versions.map(row=>[String(row.id),String(row.stock_version)]));
  return <main className="space-y-5">
    <Header title="Lot Management" description="Review manufacturer lots, move whole lots and assign expiry dates."
      actions={<><ActionLink href="/inventory/batches?view=lists">Saved medicine lists</ActionLink>{medicine&&<ActionLink href="/inventory/batches">All lots</ActionLink>}</>}/>
    <LotManager lots={lots.filter(lot=>!medicine||lot.medicine_id===medicine)
      .map(lot=>({...lot,stockVersion:versionByLot.get(lot.id)??""}))}
      warehouses={warehouses.filter(warehouse=>warehouse.active).map(warehouse=>({value:warehouse.id,label:warehouse.name}))}
      canEdit={routeFeatureState("/inventory/expiry",project.policies)==="available"}
      canTransfer={routeFeatureState("/inventory/transfers",project.policies)==="available"}/>
  </main>;
}
