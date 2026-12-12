import { notFound } from "next/navigation";
import { Building2,PackageCheck } from "lucide-react";
import Link from "@/components/ui/feature-link";
import { requireStaff } from "@/lib/auth/access";
import { readSupplierProfile,readPreferredMedicines,readSupplierTotals,readSupplierItems,supplierShareUrl } from "@/lib/inventory/suppliers";
import { formatCurrency,formatDateTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { SearchInput } from "@/components/ui/search-input";
import { requireInventoryProject,pageOffset } from "../../../inventory/_ledger/page-data";
import { ActionLink,LedgerTable,panelStyle } from "../../../inventory/_ledger/ui";
import { ExportButtons } from "../../../reports/report-controls";
import { SupplierSharing } from "../supplier-editor";

export default async function Page({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{page?:string;q?:string}>}){
  await requireStaff();const {id}=await params;await requireInventoryProject(id);
  const search=await searchParams,offset=pageOffset(search.page);
  const q=typeof search.q==="string"?search.q.trim().slice(0,160):"";
  const [supplier,totals,rows,preferred]=await Promise.all([readSupplierProfile(id),readSupplierTotals(id),readSupplierItems(id,q,51,offset),readPreferredMedicines(id)]);
  if(!supplier)notFound();
  const filter=new URLSearchParams({q}),exports=new URLSearchParams({id,q});
  const url=supplierShareUrl(supplier.share_token,supplier.share_expires_at);
  return <main className="space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-gradient-to-br from-primary/15 via-card to-card p-5">
      <div className="flex min-w-0 items-center gap-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary/15 text-primary"><Building2/></span>
        <div className="min-w-0"><p className="text-sm text-muted-foreground">Supplier profile</p><h1 className="break-words text-2xl font-bold">{supplier.name}</h1></div>
      </div>
      <div className="flex flex-wrap gap-2"><ActionLink href="/purchases/suppliers">Directory</ActionLink><ActionLink primary href={`/purchases/suppliers/${id}/edit`}>Edit profile</ActionLink></div>
    </header>
    <section className={panelStyle}>
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Contact and license</h2>
        <ExportButtons path="/purchases/suppliers/export" query={new URLSearchParams({id,section:"profile"}).toString()}/></div>
      <dl className="grid gap-4 text-sm sm:grid-cols-2 xl:grid-cols-3">
        {[[ "Contact",supplier.contact_name],["Phone",supplier.phone],["Email",supplier.email],["Address",supplier.address],
          ["Drug license",supplier.drug_license],["License expiry",supplier.license_expires_on],["Tax registration",supplier.tax_number],["Internal notes",supplier.notes]].map(([label,value])=>
          <div key={label} className="min-w-0"><dt className="text-muted-foreground">{label}</dt><dd className="whitespace-pre-wrap break-words">{value||"—"}</dd></div>)}
      </dl>
      {supplier.license_filename&&<Button asChild variant="outline"><a href={`/purchases/suppliers/${id}/license`} download>Download license PDF</a></Button>}
    </section>
    {totals.map(t=><section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label={`Supplier totals in ${t.currency}`} key={t.currency}>
      {[[ "Receipts · original units",`${t.receipts} · ${t.units}`],["Net purchases",formatCurrency(t.net,t.currency)],
        ["Payable",formatCurrency(t.payable,t.currency)],["Refund outstanding",formatCurrency(t.refund_due,t.currency)]].map(([label,value])=>
        <div className="flex items-center gap-3 rounded-xl border bg-card p-4" key={label}>
          <PackageCheck className="size-5 shrink-0 text-primary"/><div><p className="text-sm text-muted-foreground">{label}</p><p className="font-semibold tabular-nums">{value}</p></div>
        </div>)}
    </section>)}
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Supply history by lot</h2>
        <ExportButtons path="/purchases/suppliers/export" query={exports.toString()}/></div>
      <form className="flex flex-wrap gap-2 rounded-xl border bg-card p-3">
        <SearchInput name="q" maxLength={160} defaultValue={q} aria-label="Search incoming lots" placeholder="Search medicine, lot, SKU or receipt" className="min-w-0 flex-1 basis-48"/>
        <Button variant="outline">Search</Button>
      </form>
      <LedgerTable title="Supply history" columns={["Receipt","Posted","Medicine","SKU","Lot","Expiry","Originally received"]}
        rows={rows.slice(0,50).map((r,index)=>[<Link key={index} className="font-medium text-primary hover:underline" href={`/purchases/all/${r.receipt}`}>{r.reference}</Link>,
          formatDateTime(r.posted_at),r.name,r.sku,r.lot||"—",r.expiry||"—",r.units])}/>
      <nav className="flex gap-2" aria-label="Supply history pages">{offset>0&&<ActionLink href={`?${filter}&page=${offset/50}`}>Previous</ActionLink>}
        {rows.length>50&&<ActionLink href={`?${filter}&page=${offset/50+2}`}>Next</ActionLink>}</nav>
    </section>
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Preferred supplier for</h2>
      {preferred.length>50&&<p className="text-sm text-muted-foreground">Showing the first 50. Use the medicine catalog supplier filter for the full list.</p>}
      <LedgerTable title="Linked medicines" columns={["Medicine","SKU"]} rows={preferred.slice(0,50).map(m=>[
        <Link key={m.id} href={`/inventory/medicines/${m.id}`} className="font-semibold text-primary hover:underline">{m.name}</Link>,m.sku,
      ])}/>
    </section>
    <SupplierSharing id={id} url={url} expiry={supplier.share_expires_at?formatDateTime(supplier.share_expires_at):""} disabled={process.env.PHARMADEV_LOCAL_POSTGRES==="1"}/>
  </main>;
}
