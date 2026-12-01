import { readCurrentMedicines } from "@/lib/inventory/catalog";
import { medicineAvailability } from "@/lib/inventory/availability";
import POSClient from "./pos-client";

export const dynamic = "force-dynamic";

export default async function POSPage() {
  const medicines = await readCurrentMedicines();
  return <POSClient medicines={medicines.filter((medicine) => medicine.status === "active").map((medicine) => ({
    id: medicine.id,
    name: medicine.name,
    sku: medicine.sku,
    formula: medicine.formula ?? "",
    barcode: medicine.barcode ?? "",
    price: Number(medicine.selling_price),
    stock: medicine.available_quantity ?? 0,
    recorded: medicine.available_quantity !== null,
    batch: "Batch not assigned",
    category: medicine.category,
    image: medicine.primary_image ?? "/img/medicine-placeholder.png",
    unit: medicine.base_unit,
    low: medicineAvailability(medicine) === "low-stock",
  }))} />;
}
