import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth/access";
import { readSellers,sellerIdPattern } from "@/lib/sellers/data";
import { developmentConnection } from "@/lib/db/development";
import { readFeatureSettings } from "@/lib/features/settings";
import { routeFeatureState } from "@/lib/features/definitions";
import { readRange,rangeQuery,periods } from "@/lib/business-period";
import { Button } from "@/components/ui/button";
import { SellerDashboard } from "../dashboard";
import { SellerIdentity } from "../identity";
import { formatDateTime } from "@/lib/utils";
import { ActionLink,inputStyle,panelStyle } from "../../inventory/_ledger/ui";
import { ExportButtons } from "../../reports/report-controls";
import { SellerAccessForm,SellerForm,SellerShareForm } from "../forms";

export default async function SellerPage({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<Record<string,string|undefined>>}){
  await requireStaff();
  const {id}=await params;
  if(!sellerIdPattern.test(id))notFound();
  const [seller]=await readSellers(id);
  if(!seller)notFound();
  const {sql}=developmentConnection();
  const [{policies},links]=await Promise.all([
    readFeatureSettings(),
    sql`SELECT token_hash,expires_at::text FROM pharmadev_seller_shares WHERE seller_id=${id}
      AND revoked_at IS NULL AND expires_at>now() ORDER BY expires_at DESC`,
  ]);
  const search=await searchParams;
  const range=readRange(search,"all");
  const exportQuery=rangeQuery(range).toString();
  const available=(path:string)=>routeFeatureState(path,policies)==="available";
  return <main className="space-y-5">
    <SellerIdentity seller={seller}>
      <ActionLink href="/sellers">All sellers</ActionLink><ActionLink href={`/sellers/${id}/dashboard`}>View dashboard</ActionLink>
      <ActionLink href={`/sellers/${id}/export?section=profile&format=pdf`}>Profile PDF</ActionLink>
    </SellerIdentity>
    <div className="grid min-w-0 gap-5 xl:grid-cols-2">
      <section className={panelStyle}><h2 className="font-semibold">Seller profile</h2>
        {seller.archived_at?<p className="text-sm">{seller.email} · {seller.phone||"No phone recorded"}</p>:<><SellerForm seller={seller}/><hr/><SellerAccessForm seller={seller}/></>}
      </section>
      <section className={panelStyle}><h2 className="font-semibold">Sales and returns history</h2>
        <form className="grid grid-cols-2 items-end gap-2 text-sm">
          <label className="col-span-2 grid gap-1 sm:col-span-1">Export period<select name="period" defaultValue={range.key} className={inputStyle}>
            {Object.entries(periods).map(([key,label])=><option key={key} value={key}>{label}</option>)}
          </select></label>
          <Button variant="outline" className="justify-self-start">Apply</Button>
          <label className="grid gap-1">Custom start<input name="from" type="date" defaultValue={range.from} className={inputStyle}/></label>
          <label className="grid gap-1">Custom end<input name="to" type="date" defaultValue={range.to} className={inputStyle}/></label>
        </form>
        {available("/sales/history")&&<ActionLink href={`/sales/history?seller=${id}`}>View sales history</ActionLink>}
        {available("/sales/returns")&&<ActionLink href={`/sales/returns?seller=${id}`}>View returns</ActionLink>}
        {available("/sales/all")&&<div className="flex flex-wrap items-center gap-2 border-t pt-3"><span>Sales history</span><ExportButtons path={`/sellers/${id}/export`} query={`section=sales&${exportQuery}`}/></div>}
        {available("/sales/all")&&<div className="flex flex-wrap items-center gap-2 border-t pt-3"><span>Sales line items</span><ExportButtons path={`/sellers/${id}/export`} query={`section=lines&${exportQuery}`}/></div>}
        {available("/sales/returns")&&<div className="flex flex-wrap items-center gap-2 border-t pt-3"><span>Returns history</span><ExportButtons path={`/sellers/${id}/export`} query={`section=returns&${exportQuery}`}/></div>}
      </section>
    </div>
    <SellerDashboard seller={seller} search={search} policies={policies} overviewOnly filterPath={`/sellers/${id}`}/>
    {available("/sales/all")&&<section className={panelStyle}><h2 className="font-semibold">Read-only sales links</h2>
      <p className="text-sm text-muted-foreground">Anyone with the link can see this seller’s invoice references, dates, activity and amounts until it expires.</p>
      <SellerShareForm id={id}/>
      {links.map(link=><div key={link.token_hash} className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        <p className="text-sm">Expires {formatDateTime(link.expires_at)}</p><SellerShareForm id={id} tokenHash={link.token_hash}/>
      </div>)}
    </section>}
  </main>;
}
