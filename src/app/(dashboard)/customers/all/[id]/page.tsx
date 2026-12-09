import Image from "next/image";
import { MapPin, Phone, UserRound } from "lucide-react";
import { statementLinkPath } from "@/lib/reporting/statement-token";
import { CustomerAddress,ProfileExtras } from "./profile-extras";
import { imageKitConfigured } from "@/lib/media/imagekit";
import { notFound } from "next/navigation";
import { developmentConnection } from "@/lib/db/development";
import { featureState } from "@/lib/features/definitions";
import { mapsDirections } from "@/lib/inventory/delivery";
import { readCustomerDirectory } from "@/lib/inventory/shop";
import { readCustomerProfile } from "@/lib/reporting/data";
import { readRange } from "@/lib/business-period";
import { requireInventoryProject } from "../../../inventory/_ledger/page-data";
import { ActionLink } from "../../../inventory/_ledger/ui";
import type { ReportSearch } from "../../../reports/report-controls";
import { AccountActivity } from "../../transactions/account-activity";
import { ProfileControls } from "./profile-controls";

export default async function Page({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<ReportSearch>}) {
  const [{id},search]=await Promise.all([params,searchParams]);
  const project=await requireInventoryProject(id);
  const {sql,distributor}=developmentConnection();
  const images=featureState("customer_profile_images",project.policies)==="available";
  const [customer,directory,shares]=await Promise.all([readCustomerProfile(id,images),readCustomerDirectory(),sql`SELECT l.encrypted_token FROM customer_statement_links l JOIN distributors d
    ON d.id=l.distributor_id WHERE d.code=${distributor} AND l.customer_id=${id} AND l.revoked_at IS NULL AND l.expires_at>now() ORDER BY l.expires_at DESC LIMIT 1`]);
  if(!customer)notFound();
  const delivery=featureState("customer_delivery_locations",project.policies)==="available";
  const location=delivery?mapsDirections({address:customer.delivery_address??"",lat:customer.delivery_lat??null,lng:customer.delivery_lng??null}):"";
  const range=readRange(search,"all");
  return <main className="space-y-5">
    <section className="overflow-hidden rounded-2xl border bg-card">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b bg-primary/5 p-5 sm:p-6">
        <div className="flex min-w-0 items-center gap-4">
          {customer.avatar?<Image src={customer.avatar} alt="" unoptimized width={64} height={64} className="size-16 rounded-xl border object-cover"/>:
            <span className="grid size-16 shrink-0 place-items-center rounded-xl bg-primary/15 text-xl font-bold">{customer.name.slice(0,2).toUpperCase()}</span>}
          <div className="min-w-0"><h1 className="break-words text-2xl font-bold">{customer.name}</h1>
            <p className="text-sm text-muted-foreground">{customer.kind==="pharmacy"?"Pharmacy":"Individual customer"} · {customer.deleted_at?"Deleted":customer.archived_at?"Archived":"Active"}</p>
          </div>
        </div>
        <ActionLink href="/customers/all">All Customers</ActionLink>
      </div>
      <div className="grid gap-5 p-5 sm:grid-cols-2 sm:p-6 lg:grid-cols-3">
        <div><p className="text-sm text-muted-foreground">Customer ID</p><p className="mt-1">{customer.customer_code||"—"}</p></div>
        {customer.kind==="pharmacy"&&<div><p className="text-sm text-muted-foreground">Pharmacy license</p><p className="mt-1">{customer.license_number||"—"}</p></div>}
        <div><p className="flex items-center gap-2 text-sm text-muted-foreground"><Phone size={15}/>Phone</p><p className="mt-1">{customer.phone||"—"}</p></div>
        <div><p className="flex items-center gap-2 text-sm text-muted-foreground"><UserRound size={15}/>Group</p><p className="mt-1">{customer.group_name||"—"}</p></div>
        {delivery&&<div><p className="flex items-center gap-2 text-sm text-muted-foreground"><MapPin size={15}/>Delivery address</p>
          <CustomerAddress address={customer.delivery_address??""} location={location}/></div>}
      </div>
    </section>
    <ProfileControls customer={delivery?customer:{...customer,delivery_address:"",delivery_lat:null,delivery_lng:null}} groups={directory.groups}
      range={range} shareEnabled={featureState("customer_public_statements",project.policies)==="available"} activeShare={shares.length>0}
      initialPath={statementLinkPath(shares[0]?.encrypted_token)} />
    <ProfileExtras id={id} notes={customer.notes} avatar={customer.avatar} imageEnabled={images} uploadConfigured={imageKitConfigured()} readOnly={!!customer.archived_at}/>
    <AccountActivity path={`/customers/all/${id}`} customer={id} search={search}/>
  </main>;
}
