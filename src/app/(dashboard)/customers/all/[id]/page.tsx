import { notFound } from "next/navigation";
import { developmentConnection } from "@/lib/db/development";
import { featureState } from "@/lib/features/definitions";
import { mapsDirections } from "@/lib/inventory/delivery";
import { readCustomerDirectory } from "@/lib/inventory/shop";
import { readCustomerProfile } from "@/lib/reporting/data";
import { readRange } from "@/lib/business-period";
import { requireInventoryProject } from "../../../inventory/_ledger/page-data";
import { Header,ActionLink,panelStyle } from "../../../inventory/_ledger/ui";
import type { ReportSearch } from "../../../reports/report-controls";
import { AccountActivity } from "../../transactions/account-activity";
import { ProfileControls } from "./profile-controls";

export default async function Page({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<ReportSearch>}) {
  const [{id},search]=await Promise.all([params,searchParams]);
  const project=await requireInventoryProject(id);
  const {sql,distributor}=developmentConnection();
  const [customer,directory,shares]=await Promise.all([readCustomerProfile(id),readCustomerDirectory(),sql`SELECT 1 FROM customer_statement_links l JOIN distributors d
    ON d.id=l.distributor_id WHERE d.code=${distributor} AND l.customer_id=${id} AND l.revoked_at IS NULL AND l.expires_at>now() LIMIT 1`]);
  if(!customer)notFound();
  const delivery=featureState("customer_delivery_locations",project.policies)==="available";
  const location=delivery?mapsDirections({address:customer.delivery_address??"",lat:customer.delivery_lat??null,lng:customer.delivery_lng??null}):"";
  const range=readRange(search,"all");
  return <main className="space-y-5">
    <Header title={customer.name} description={`${customer.kind==="pharmacy"?"Pharmacy":"Individual customer"} · ${customer.archived_at?"Archived":"Active"}`}
      actions={<ActionLink href="/customers/all">All Customers</ActionLink>}/>
    <section className={panelStyle}>
      <div className="flex flex-wrap gap-6 text-sm">
        <div><p className="text-muted-foreground">Phone</p><p>{customer.phone||"—"}</p></div>
        <div><p className="text-muted-foreground">Group</p><p>{customer.group_name||"—"}</p></div>
        {location&&<div><p className="text-muted-foreground">Delivery</p><a href={location} target="_blank" rel="noreferrer" className="text-primary underline">{customer.delivery_address||"Open in Maps"}</a></div>}
      </div>
    </section>
    <ProfileControls customer={delivery?customer:{...customer,delivery_address:"",delivery_lat:null,delivery_lng:null}} groups={directory.groups}
      range={range} shareEnabled={featureState("customer_public_statements",project.policies)==="available"} activeShare={shares.length>0}/>
    <AccountActivity path={`/customers/all/${id}`} customer={id} search={search}/>
  </main>;
}
