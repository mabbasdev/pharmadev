import { requireWorkspace } from "@/lib/auth/access";
import { readSellers } from "@/lib/sellers/data";
import { SellerDashboard } from "../sellers/dashboard";
import { ActionLink,Header } from "../inventory/_ledger/ui";
import { notFound } from "next/navigation";
import { readDashboardLedger,readInventoryDocuments,readBatches } from "@/lib/inventory/ledger";
import { routeFeatureState } from "@/lib/features/definitions";
import { readProjectSettings } from "@/lib/features/settings";
import { readCurrentMedicines } from "@/lib/inventory/catalog";
import { medicineAvailability } from "@/lib/inventory/availability";
import { readRange } from "@/lib/business-period";
import { readReportTrend } from "@/lib/reporting/data";
import { readExpiryNotices,readExpirySettings } from "@/lib/inventory/notifications";
import DashboardClient from "./dashboard-client";

export default async function DashboardPage({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}) {
  const access=await requireWorkspace();
  const search=await searchParams;
  const range=readRange(search,"month");
  const policies = (await readProjectSettings().catch(() => null))?.policies ?? {};
  if(access.seller){
    const [seller]=await readSellers(access.user.id);
    if(!seller)notFound();
    return <div className="min-w-0 space-y-5">
      <Header title={`Welcome, ${seller.name}`} description="Your sales, returns and tasks."/>
      <SellerDashboard seller={seller} search={search} canWrite policies={policies}/>
    </div>;
  }
  const sellers=await readSellers();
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
  if(expirySettings&&routeFeatureState("/inventory/expiry",policies)==="available"){
    const notices=await readExpiryNotices(expirySettings.lead_minutes,undefined,expiry).catch(()=>[]);
    catalogCounts["Expiry Alerts"]=notices.length;
  }
  const categoryData = [...categoryCounts].map(([category, value]) => ({ category, value }));
  return <><DashboardClient operatorName={access.user.name} catalogCounts={catalogCounts} categoryData={categoryData} ledger={ledger} range={range} trend={trend?.map(point=>({
    ...point,purchases:routeFeatureState("/purchases/all",policies)==="available"?point.purchases:0,
  }))??null}
    sales={sales.slice(0,6)} expiry={expiry.filter(b=>Number(b.physical)>0).slice(0,6)} />
    <div className="mt-6 min-w-0 space-y-3" id="seller-performance">
      <div className="flex flex-wrap gap-2"><ActionLink href="/sellers">Manage sellers</ActionLink>
        {sellers.filter(s=>!s.archived_at).map(s=><ActionLink key={s.id} href={`/sellers/${s.id}/dashboard`} className="h-auto max-w-full whitespace-normal text-left [overflow-wrap:anywhere]">{s.name}’s dashboard</ActionLink>)}
      </div>
      <SellerDashboard search={search} policies={policies}/>
    </div>
  </>;
}
