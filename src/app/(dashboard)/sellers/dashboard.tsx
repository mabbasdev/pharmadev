import Link from "@/components/ui/feature-link";
import { Button } from "@/components/ui/button";
import { Plus,Check,Trash2,ShoppingCart,Receipt,RotateCcw } from "lucide-react";
import { periods,readRange } from "@/lib/business-period";
import { sellerMetrics,sellerTasks,sellerTrend,type Seller } from "@/lib/sellers/data";
import { readInventoryDocuments } from "@/lib/inventory/ledger";
import { invoiceAmount,invoiceUnits } from "@/lib/inventory/invoice-arithmetic";
import { formatCurrency,formatDateTime } from "@/lib/utils";
import { routeFeatureState,type FeaturePolicies } from "@/lib/features/definitions";
import { inputStyle,LedgerTable,panelStyle } from "../inventory/_ledger/ui";
import { SellerComparison,SellerTrendChart } from "./comparison";
import { updateSellerTask } from "./actions";

type Search=Record<string,string|undefined>;

export async function SellerDashboard({seller,search,canWrite,policies}:{seller?:Seller;search:Search;canWrite?:boolean;policies:FeaturePolicies}){
  const range=readRange(search);
  const available=(path:string)=>routeFeatureState(path,policies)==="available";
  const reportAvailable=available("/sales/all")||available("/sales/invoices");
  const [metrics,tasks,sales,trend]=await Promise.all([
    reportAvailable?sellerMetrics(range,seller?.id):[],
    seller?sellerTasks(seller.id):[],
    seller&&available("/sales/all")?readInventoryDocuments("sale",undefined,0,{seller:seller.id,limit:6}):[],
    seller&&reportAvailable?sellerTrend(seller.id,range):[],
  ]);
  const totals=new Map<string,{sales:number;returns:number;net:bigint}>();
  for(const row of metrics){
    const subtotal=totals.get(row.currency)??{sales:0,returns:0,net:BigInt(0)};
    subtotal.sales+=row.sales;subtotal.returns+=row.returns;subtotal.net+=invoiceUnits(row.net);
    totals.set(row.currency,subtotal);
  }
  return <div className="space-y-5">
    {seller&&canWrite&&<div className="flex flex-wrap gap-2">
      {available("/sales/pos")&&<Button asChild><Link href="/sales/pos"><ShoppingCart/>New sale</Link></Button>}
      {available("/sales/all")&&<Button variant="outline" asChild><Link href="/sales/all"><Receipt/>My sales</Link></Button>}
      {available("/sales/returns")&&<Button variant="outline" asChild><Link href="/sales/returns"><RotateCcw/>My returns</Link></Button>}
    </div>}
    {reportAvailable&&<section className={panelStyle}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="font-semibold">{seller?"Sales performance":"Seller performance"}</h2>
          <p className="text-sm text-muted-foreground">Sales and returns by posting date in Pakistan time. Revenue excludes tax.</p></div>
        <form className="flex flex-wrap gap-2">
          <select name="period" aria-label="Reporting period" defaultValue={range.key} className="rounded-lg border bg-background px-2 text-sm">
            {Object.entries(periods).map(([key,label])=><option key={key} value={key}>{label}</option>)}
          </select>
          <input type="date" name="from" aria-label="From date for custom period" defaultValue={range.from} className="rounded-lg border bg-background px-2 text-sm"/>
          <input type="date" name="to" aria-label="To date for custom period" defaultValue={range.to} className="rounded-lg border bg-background px-2 text-sm"/>
          <Button variant="outline" size="sm">Apply</Button>
        </form>
      </div>
      {[...totals].map(([currency,value])=><dl key={currency} className="grid gap-2 sm:grid-cols-3">
        {[["Sales",value.sales],["Returns",value.returns],["Net revenue",formatCurrency(invoiceAmount(value.net),currency)]].map(([label,stat])=><div key={label} className="rounded-xl border bg-muted/35 px-4 py-3">
          <dt className="text-sm text-muted-foreground">{label}</dt><dd className="text-xl font-semibold tabular-nums">{stat}</dd>
        </div>)}
      </dl>)}
      <SellerComparison rows={metrics} compare={!seller}/>
      {seller&&trend.length>0&&<SellerTrendChart rows={trend} hourly={range.from===range.to}/>}
    </section>}
    {seller&&<div className="grid items-start gap-5 xl:grid-cols-[2fr_1fr]">
      {available("/sales/all")&&<section className={panelStyle}>
        <h2 className="font-semibold">Recent sales</h2>
        <LedgerTable title="Recent sales" columns={["Invoice","Date","Total","Status"]} rows={sales.map(s=>[
          <Link key={s.id} className="font-semibold text-primary hover:underline" href={`/sales/all/${s.id}`}>{s.reference}</Link>,formatDateTime(s.posted_at),formatCurrency(s.total??"0",s.currency),s.payment_status,
        ])}/>
      </section>}
      <section className={panelStyle}><h2 className="font-semibold">To-do list</h2>
        {canWrite&&<form className="flex gap-2" action={updateSellerTask}>
          <input type="hidden" name="operation" value="add"/><input name="title" required maxLength={240} placeholder="Add a task" aria-label="Task" className={inputStyle}/>
          <Button size="icon" aria-label="Add task"><Plus/></Button>
        </form>}
        {!tasks.length&&<p className="text-sm text-muted-foreground">No tasks yet.</p>}
        <ul className="space-y-2">{tasks.map(task=><li key={task.id} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
          <span className={`min-w-0 flex-1 break-words ${task.completed?"text-muted-foreground line-through":""}`}>{task.title}</span>
          {canWrite?<form className="flex items-center gap-1" action={updateSellerTask}>
            <input type="hidden" name="id" value={task.id}/>
            <Button name="operation" value="toggle" size="icon" variant="ghost" aria-label={task.completed?"Reopen task":"Complete task"} aria-pressed={task.completed}><Check/></Button>
            <Button name="operation" value="delete" size="icon" variant="ghost" aria-label="Remove task"><Trash2/></Button>
          </form>:<span className="text-xs text-muted-foreground">{task.completed?"Done":"Open"}</span>}
        </li>)}</ul>
      </section>
    </div>}
  </div>;
}
