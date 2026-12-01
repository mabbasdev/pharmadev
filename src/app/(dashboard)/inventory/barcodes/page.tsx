import { readCurrentMedicines } from "@/lib/inventory/catalog";
import CatalogInventory from "../medicines/catalog-inventory";

export const dynamic = "force-dynamic";

export default async function BarcodesPage() {
  return <CatalogInventory medicines={await readCurrentMedicines()} />;
}
