import { localPostgresEnabled } from "@/lib/db/local-postgres";
import { requireWorkspace } from "@/lib/auth/access";
import { readCustomerDirectory } from "@/lib/inventory/shop";
import { readProjectSettings } from "@/lib/features/settings";
import { routeFeatureState } from "@/lib/features/definitions";
import { readCurrentMedicines } from "@/lib/inventory/catalog";
import { readWarehouseStock } from "@/lib/inventory/warehouse-stock";
import { workspaceConfigured } from "@/lib/db/development";
import POSClient from "./pos-client";

export const dynamic = "force-dynamic";

export default async function POSPage() {
  const {seller}=await requireWorkspace();
  const project=await readProjectSettings();
  const customerAccess=!!project&&routeFeatureState("/customers/all",project.policies)==="available";
  const [medicines, stock, directory] = await Promise.all([readCurrentMedicines(), workspaceConfigured()
    ? readWarehouseStock() : {warehouses:[],quantities:[]},customerAccess?readCustomerDirectory():{customers:[],groups:[]}]);
  return <POSClient customers={directory.customers} groups={directory.groups} canCreateCustomer={customerAccess&&!localPostgresEnabled()} canSavePrice={!seller&&!localPostgresEnabled()} offlineCheckout={localPostgresEnabled()} warehouses={stock.warehouses} quantities={stock.quantities}
    products={medicines.filter(m => m.status==="active").map(m=>({
      id:m.id,name:m.name,sku:m.sku,formula:m.formula??"",barcode:m.barcode??"",price:Number(m.selling_price),warrantyPrice:m.warranty_price==null?null:Number(m.warranty_price),
      stock:0,recorded:false,batch:"Allocated at checkout",category:m.category,unit:m.base_unit,
      image:m.primary_image??"/img/medicine-placeholder.png",low:false,threshold:m.low_stock_threshold,
    }))}/>;
}
