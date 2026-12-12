import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { SearchInput } from "@/components/ui/search-input";
import { clientSuspended } from "@/lib/auth/access";
import { deliveryAccess } from "@/lib/inventory/delivery-directory";
import { readSharedSupplier,readSupplierItems } from "@/lib/inventory/suppliers";
import { formatDateTime } from "@/lib/utils";
import { pageOffset } from "../../../(dashboard)/inventory/_ledger/page-data";
import { LedgerTable } from "../../../(dashboard)/inventory/_ledger/ui";

export const dynamic="force-dynamic";
export const metadata={title:"Supplier history | PharmaDev",robots:{index:false,follow:false},referrer:"no-referrer"};

export default async function Page({params,searchParams}:{params:Promise<{token:string}>;searchParams:Promise<{q?:string;page?:string}>}){
  if(await clientSuspended()||!await deliveryAccess("/purchases/suppliers"))notFound();
  const {token}=await params;
  const supplier=await readSharedSupplier(token);
  if(!supplier)notFound();
  const search=await searchParams,q=typeof search.q==="string"?search.q.trim().slice(0,160):"",offset=pageOffset(search.page);
  const rows=await readSupplierItems(supplier.id,q,51,offset),query=new URLSearchParams({q});
  return <main className="mx-auto max-w-6xl space-y-4 p-4 sm:p-8">
    <header className="rounded-xl border bg-card p-5"><p className="font-semibold text-primary">PharmaDev</p><h1 className="text-2xl font-bold">{supplier.name}</h1>
      <p className="text-sm text-muted-foreground">Read-only supply history · Expires {formatDateTime(supplier.share_expires_at)}</p></header>
    <form className="flex flex-wrap gap-2"><SearchInput name="q" maxLength={160} defaultValue={q} aria-label="Search supplier history" placeholder="Medicine, receipt or lot" className="min-w-0 flex-1 basis-44"/><Button variant="outline">Search</Button></form>
    <LedgerTable title="Supply history" columns={["Receipt","Posted","Medicine","SKU","Lot","Expiry","Originally received"]}
      rows={rows.slice(0,50).map(r=>[r.reference,formatDateTime(r.posted_at),r.name,r.sku,r.lot||"—",r.expiry||"—",r.units])}/>
    <nav aria-label="Supply history pages" className="flex gap-3 text-sm text-primary">
      {offset>0&&<a href={`?${query}&page=${offset/50}`}>Previous</a>}
      {rows.length>50&&<a href={`?${query}&page=${offset/50+2}`}>Next</a>}
    </nav>
  </main>;
}
