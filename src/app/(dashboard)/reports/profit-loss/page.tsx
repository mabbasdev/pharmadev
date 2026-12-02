import { readSalesTotals } from "@/lib/inventory/ledger";
import { formatCurrency } from "@/lib/utils";
import { requireInventoryProject } from "../../inventory/_ledger/page-data";
import { Header,LedgerTable } from "../../inventory/_ledger/ui";

export default async function Page() {
  await requireInventoryProject();
  const rows=await readSalesTotals();
  return <main className="space-y-5"><Header title="Sales Revenue and Gross Profit" description="Posted POS sales by warehouse. Revenue excludes tax, and gross profit subtracts the recorded batch costs."/>
    <LedgerTable title="Warehouse gross profit" columns={["Warehouse","Currency","Sales","Net revenue","Cost of goods sold","Gross profit"]}
      rows={rows.map(r=>[r.warehouse,r.currency,r.sales,...[r.revenue,r.cost,r.profit].map(amount=>amount===null?"—":formatCurrency(Number(amount),r.currency))])}/></main>;
}
