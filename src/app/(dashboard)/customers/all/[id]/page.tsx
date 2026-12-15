import { requireWorkspace } from "@/lib/auth/access";
import { PricingBadge } from "@/components/ui/pricing-badge";
import { customerPricingTier } from "@/lib/inventory/pricing-tier";
import Image from "next/image";
import { BadgeCheck, Mail, MapPin, Phone, UserRound } from "lucide-react";
import { statementLinkPath } from "@/lib/reporting/statement-token";
import { CustomerAddress,ProfileExtras } from "./profile-extras";
import { imageKitConfigured } from "@/lib/media/imagekit";
import { notFound } from "next/navigation";
import { developmentConnection } from "@/lib/db/development";
import { featureState } from "@/lib/features/definitions";
import { mapsDirections } from "@/lib/inventory/delivery";
import { readCustomerProfile } from "@/lib/reporting/data";
import { readRange } from "@/lib/business-period";
import { requireInventoryProject } from "../../../inventory/_ledger/page-data";
import { ActionLink } from "../../../inventory/_ledger/ui";
import type { ReportSearch } from "../../../reports/report-controls";
import { AccountActivity } from "../../transactions/account-activity";
import { ProfileControls } from "./profile-controls";

export default async function Page({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<ReportSearch>}) {
  const [{id},search]=await Promise.all([params,searchParams]);
  const {seller}=await requireWorkspace();
  const project=await requireInventoryProject(id);
  const {sql,distributor}=developmentConnection();
  const images=!seller&&featureState("customer_profile_images",project.policies)==="available";
  const [customer,shares]=await Promise.all([readCustomerProfile(id,images),seller?[]:sql`SELECT l.encrypted_token FROM customer_statement_links l JOIN distributors d
    ON d.id=l.distributor_id WHERE d.code=${distributor} AND l.customer_id=${id} AND l.revoked_at IS NULL AND l.expires_at>now() ORDER BY l.expires_at DESC LIMIT 1`]);
  if(!customer||(seller&&(customer.archived_at||customer.deleted_at)))notFound();
  const delivery=featureState("customer_delivery_locations",project.policies)==="available";
  const location=delivery?mapsDirections({address:customer.delivery_address??"",lat:customer.delivery_lat??null,lng:customer.delivery_lng??null}):"";
  const range=readRange(search,"all");
  const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Karachi",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const expired=Boolean(customer.license_expires_on && customer.license_expires_on<today);
  const expires=customer.license_expires_on ? new Intl.DateTimeFormat("en-GB",{dateStyle:"medium",timeZone:"UTC"}).format(new Date(customer.license_expires_on)) : "—";
  return <main className="space-y-5">
    <section className="overflow-hidden rounded-2xl border bg-card">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b bg-primary/5 p-5 sm:p-6">
        <div className="flex min-w-0 items-center gap-4">
          {customer.avatar?<Image src={customer.avatar} alt="" unoptimized width={64} height={64} className="size-16 rounded-xl border object-cover"/>:
            <span className="grid size-16 shrink-0 place-items-center rounded-xl bg-primary/15 text-xl font-bold">{customer.name.slice(0,2).toUpperCase()}</span>}
          <div className="min-w-0"><h1 className="break-words text-2xl font-bold">{customer.name}</h1>
            <PricingBadge customer tier={customerPricingTier(customer)}/><p className="text-sm text-muted-foreground">{customer.kind==="pharmacy"?"Pharmacy":"Individual customer"} · {customer.deleted_at?"Deleted":customer.archived_at?"Archived":"Active"}</p>
          </div>
        </div>
        <ActionLink href="/customers/all">All Customers</ActionLink>
      </div>
      <div className="grid gap-5 p-5 sm:grid-cols-2 sm:p-6 lg:grid-cols-3">
        <div><p className="text-sm text-muted-foreground">Customer ID</p><p className="mt-1">{customer.customer_code||"—"}</p></div>
        <div><p className="flex items-center gap-2 text-sm text-muted-foreground"><UserRound size={15}/>Contact person</p><p className="mt-1">{customer.contact_name||"—"}</p></div>
        <div><p className="flex items-center gap-2 text-sm text-muted-foreground"><Mail size={15}/>Contact email</p><p className="mt-1 break-all">{customer.contact_email||"—"}</p></div>
        <div><p className="flex items-center gap-2 text-sm text-muted-foreground"><Phone size={15}/>Phone</p><p className="mt-1">{customer.phone||"—"}</p></div>
        <div><p className="flex items-center gap-2 text-sm text-muted-foreground"><UserRound size={15}/>Group</p><p className="mt-1">{customer.group_name||"—"}</p></div>
        {delivery&&<div><p className="flex items-center gap-2 text-sm text-muted-foreground"><MapPin size={15}/>Delivery address</p>
          <CustomerAddress address={customer.delivery_address??""} location={location}/></div>}
      </div>
    </section>
    {customer.kind==="pharmacy" && <section className="rounded-xl border bg-card p-5">
      <h2 className="flex items-center gap-2 text-base font-semibold"><BadgeCheck className="size-5 text-primary"/>Pharmacy license</h2>
      <dl className="mt-4 grid gap-4 sm:grid-cols-2">
        <div><dt className="text-sm text-muted-foreground">License #</dt><dd className="mt-1">{customer.license_number||"—"}</dd></div>
        <div><dt className="text-sm text-muted-foreground">Expires</dt>
          <dd className="mt-1 flex items-center gap-2">{expires}{expired&&<span className="rounded-full bg-destructive/10 px-2.5 py-1 text-xs font-medium text-destructive">Expired</span>}</dd></div>
      </dl>
    </section>}
    {!seller&&<><ProfileControls customer={delivery?customer:{...customer,delivery_address:"",delivery_lat:null,delivery_lng:null}}
      range={range} shareEnabled={featureState("customer_public_statements",project.policies)==="available"} activeShare={shares.length>0}
      initialPath={statementLinkPath(shares[0]?.encrypted_token)} />
    <ProfileExtras id={id} notes={customer.notes} avatar={customer.avatar} imageEnabled={images} uploadConfigured={await imageKitConfigured()} readOnly={!!customer.archived_at}/>
    <section id="customer-transactions" className="scroll-mt-24"><AccountActivity path={`/customers/all/${id}`} customer={id} search={search}/></section></>}
  </main>;
}
