"use server";
import { requireWorkspace } from "@/lib/auth/access";
import { cookies } from "next/headers";
import { routeFeatureState } from "@/lib/features/definitions";
import { readFeatureSettings } from "@/lib/features/settings";
import { readColumnSelection } from "@/lib/reporting/sales-columns";

export async function saveSalesReportColumns(selection:string) {
  await requireWorkspace();
  if(typeof selection!=="string"||selection.length>240||routeFeatureState("/reports/sales",(await readFeatureSettings()).policies)!=="available")return;
  (await cookies()).set("pharmadev-sales-report-columns",readColumnSelection(selection).join(","),{httpOnly:true,sameSite:"lax",path:"/reports",maxAge:360*86400});
}
