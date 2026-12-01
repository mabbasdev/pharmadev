import { notFound } from "next/navigation";
import { isDevelopment } from "@/lib/db/development";
import { readCatalogFeatures } from "@/lib/features/settings";
import { readCatalog } from "@/lib/inventory/catalog";
import HistoryTable from "./history-table";

export const dynamic = "force-dynamic";
export const metadata = { title: "Medicine History" };

export default async function MedicineHistoryPage() {
  if (!isDevelopment() || !(await readCatalogFeatures()).medicine_history) notFound();
  const { medicines } = await readCatalog(undefined, true);
  return <HistoryTable medicines={medicines} />;
}
