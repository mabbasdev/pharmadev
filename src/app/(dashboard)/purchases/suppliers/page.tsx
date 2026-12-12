import { requireStaff } from "@/lib/auth/access";
import { readSupplierDirectory } from "@/lib/inventory/suppliers";
import Link from "@/components/ui/feature-link";
import { SearchInput } from "@/components/ui/search-input";
import { Button } from "@/components/ui/button";
import { requireInventoryProject,pageOffset } from "../../inventory/_ledger/page-data";
import { ActionLink,Header,LedgerTable } from "../../inventory/_ledger/ui";
import { ExportButtons } from "../../reports/report-controls";
import { PurchaseActions } from "../purchase-controls";

export default async function Page({searchParams}:{searchParams:Promise<{q?:string;page?:string}>}){
  await requireStaff();await requireInventoryProject();
  const search=await searchParams,offset=pageOffset(search.page);
  const q=typeof search.q==="string"?search.q.trim().slice(0,160):"";
  const suppliers=await readSupplierDirectory(q,51,offset);
  const filter=new URLSearchParams({q});
  return <main className="space-y-5">
    <Header title="Suppliers" actions={<><ExportButtons path="/purchases/suppliers/export" query={filter.toString()}/><ActionLink href="/purchases/suppliers/new" primary>Add supplier</ActionLink></>}/>
    <form className="flex flex-wrap gap-3 rounded-xl border bg-card p-4">
      <SearchInput className="min-w-0 flex-1 basis-48" aria-label="Search suppliers" name="q" defaultValue={q} maxLength={160} placeholder="Search supplier, contact or license"/>
      <Button>Search</Button>
    </form>
    <LedgerTable title="Supplier directory" columns={["Supplier","Contact","Phone","Drug license","Linked medicines","Receipts","Actions"]}
      rows={suppliers.slice(0,50).map(s=>[<Link key="supplier" className="font-semibold text-primary hover:underline" href={`/purchases/suppliers/${s.id}`}>{s.name}</Link>,
        s.contact_name||s.email||"—",s.phone||"—",s.drug_license||"—",s.linked,s.purchases,
        <PurchaseActions key="actions" href={`/purchases/suppliers/${s.id}`} edit={`/purchases/suppliers/${s.id}/edit`} editLabel="Edit supplier"/>])}/>
    <nav className="flex gap-2" aria-label="Supplier pages">{offset>0&&<ActionLink href={`?${filter}&page=${offset/50}`}>Previous</ActionLink>}
      {suppliers.length>50&&<ActionLink href={`?${filter}&page=${offset/50+2}`}>Next</ActionLink>}</nav>
  </main>;
}
