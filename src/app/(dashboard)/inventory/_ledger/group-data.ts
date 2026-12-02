import "server-only";
import { readCatalog } from "@/lib/inventory/catalog";

export async function readGroupMedicines(includeArchived=false) {
  const {medicines}=await readCatalog(undefined,includeArchived);
  return medicines.map(m=>({id:m.id,name:m.name+" · "+m.sku,unit:m.base_unit,price:m.purchase_price}));
}
