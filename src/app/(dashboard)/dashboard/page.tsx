import { readDashboardLedger,readInventoryDocuments,readBatches } from "@/lib/inventory/ledger";
import { routeFeatureState } from "@/lib/features/definitions";
import { readProjectSettings } from "@/lib/features/settings";
import { readCurrentMedicines } from "@/lib/inventory/catalog";
import { medicineAvailability } from "@/lib/inventory/availability";
import { readRange } from "@/lib/business-period";
import { readReportTrend } from "@/lib/reporting/data";
import { readExpirySettings } from "@/lib/inventory/notifications";
import DashboardClient from "./dashboard-client";

export default async function DashboardPage({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}) {
  const range=readRange(await searchParams,"month");
  const policies = (await readProjectSettings().catch(() => null))?.policies ?? {};
  const medicines = ["/inventory/medicines", "/inventory/stock"].some((path) => routeFeatureState(path, policies) === "available")
    ? await readCurrentMedicines().catch(() => null)
    : null;
  const categoryCounts = new Map<string, number>();
  const catalogCounts: Partial<Record<string, number>> = {};
  if (medicines) {
    catalogCounts["Total Medicines"] = medicines.length;
    const stockStates = medicines.map(medicineAvailability);
    if (stockStates.some((state) => state !== "unrecorded")) {
      catalogCounts["Low Stock"] = stockStates.filter((state) => state === "low-stock").length;
      catalogCounts["Out of Stock"] = stockStates.filter((state) => state === "out-of-stock").length;
    }
    for (const { category } of medicines) {
      categoryCounts.set(category, (categoryCounts.get(category) ?? 0) + 1);
    }
  }
  const [ledger,sales,expiry,trend,expirySettings] = await Promise.all([
    readDashboardLedger().catch(()=>null),
    routeFeatureState("/sales/all",policies)==="available" ? readInventoryDocuments("sale").catch(()=>[]) : [],
    routeFeatureState("/inventory/expiry",policies)==="available" ? readBatches().catch(()=>[]) : [],
    readReportTrend(range).catch(()=>null),
    readExpirySettings().catch(()=>null),
  ]);
  if(expirySettings){
    catalogCounts["Expiry Alerts"]=expiry.filter(batch=>(Number(batch.physical)>0||Number(batch.in_transit)>0)
      &&Date.parse(batch.expiry_cutoff)<=Date.now()+expirySettings.lead_minutes*60000).length;
  }
  const categoryData = [...categoryCounts].map(([category, value]) => ({ category, value }));
  return <DashboardClient catalogCounts={catalogCounts} categoryData={categoryData} ledger={ledger} range={range} trend={trend?.map(point=>({
    ...point,purchases:routeFeatureState("/purchases/all",policies)==="available"?point.purchases:0,
  }))??null}
    sales={sales.slice(0,6)} expiry={expiry.filter(b=>Number(b.physical)>0).slice(0,6)} />;
}
