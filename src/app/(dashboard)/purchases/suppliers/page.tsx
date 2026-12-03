import { readSuppliers } from "@/lib/inventory/purchases";
import Link from "@/components/ui/feature-link";
import { SearchInput } from "@/components/ui/search-input";
import { Button } from "@/components/ui/button";
import { requireInventoryProject } from "../../inventory/_ledger/page-data";
import { Header,LedgerTable } from "../../inventory/_ledger/ui";
import { SupplierEditor } from "./supplier-editor";

export default async function Page({searchParams}:{searchParams:Promise<{q?:string}>}){
  await requireInventoryProject();const q=(await searchParams).q?.slice(0,160)??"",suppliers=await readSuppliers(null,q);
  return <main className="space-y-5"><Header title="Suppliers" description="Find registered suppliers and review their purchase records."/>
    <div className="grid gap-3 lg:grid-cols-2"><form className="flex items-end gap-3 rounded-xl border bg-card p-4">
      <SearchInput name="q" defaultValue={q} placeholder="Find a supplier"/><Button>Search</Button>
    </form><SupplierEditor/></div>
    <LedgerTable title="Suppliers" columns={["Supplier","Posted purchases","Units originally received"]}
      rows={suppliers.map(s=>[<Link key="supplier" className="font-semibold text-primary hover:underline" href={`/purchases/suppliers/${s.id}`}>{s.name}</Link>,s.purchases,s.units])}/>
  </main>;
}
