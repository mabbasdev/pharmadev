import Link from "@/components/ui/feature-link";
import { Button } from "@/components/ui/button";
import { ArrowRight,Plus,Check,Trash2,ShoppingCart,Receipt,RotateCcw,Truck,Users,Wallet,ClipboardList } from "lucide-react";
import { readRange } from "@/lib/business-period";
import { readSellers,sellerCustomers,sellerMetrics,sellerTasks,sellerTrend,type Seller } from "@/lib/sellers/data";
import { readInventoryDocuments } from "@/lib/inventory/ledger";
import { invoiceAmount,invoiceUnits } from "@/lib/inventory/invoice-arithmetic";
import { formatCurrency,formatDateTime } from "@/lib/utils";
import { routeFeatureState,type FeaturePolicies } from "@/lib/features/definitions";
import { ActionLink,inputStyle,LedgerTable,panelStyle } from "../inventory/_ledger/ui";
import { SellerPerformance } from "./comparison";
import { SaleStatus } from "../sales/sale-status";
import { updateSellerTask } from "./actions";

type Search=Record<string,string|undefined>;

export async function SellerDashboard({seller,search,canWrite,policies,overviewOnly=false,filterPath}:{seller?:Seller;search:Search;canWrite?:boolean;policies:FeaturePolicies; overviewOnly?:boolean;filterPath?:string}){
  const range=readRange(search);
  const available=(path:string)=>routeFeatureState(path,policies)==="available";
  const reportAvailable=available("/sales/all")||available("/sales/invoices");
  const [metrics,tasks,sales,trend,people,customers]=await Promise.all([
    reportAvailable?sellerMetrics(range,seller?.id):[],
    seller&&!overviewOnly?sellerTasks(seller.id):[],
    seller&&!overviewOnly&&available("/sales/all")?readInventoryDocuments("sale",undefined,0,{seller:seller.id,limit:6}):[],
    seller&&reportAvailable?sellerTrend(seller.id,range):[],
    !seller&&reportAvailable?readSellers():[],
    seller&&!overviewOnly&&available("/customers/all")?sellerCustomers(seller.id):[],
  ]);
  const totals=new Map<string,{sales:number;returns:number;net:bigint}>();
  for(const row of metrics){
    const subtotal=totals.get(row.currency)??{sales:0,returns:0,net:BigInt(0)};
    subtotal.sales+=row.sales;subtotal.returns+=row.returns;subtotal.net+=invoiceUnits(row.net);
    totals.set(row.currency,subtotal);
  }
  return <div className="min-w-0 space-y-5">
    {seller&&canWrite&&<section className="overflow-hidden rounded-2xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-gradient-to-br from-primary/15 via-primary/5 to-transparent p-5 sm:p-6">
        <div className="flex items-center gap-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary/15 text-primary"><ShoppingCart className="size-6"/></span>
          <div><h2 className="text-xl font-bold">Point of sale</h2><p className="mt-1 text-sm text-muted-foreground">Start an order or pick up a customer request.</p></div>
        </div>
        {available("/sales/pos")&&<Button asChild size="lg" className="w-full gap-3 sm:w-auto"><Link href="/sales/pos">New sale<ArrowRight/></Link></Button>}
      </div>
      <div className="grid grid-cols-1 gap-2 border-t p-3 min-[380px]:grid-cols-2 sm:flex sm:flex-wrap sm:p-4">
        {available("/sales/all")&&<Button variant="ghost" asChild><Link href="/sales/all"><Receipt/>My sales</Link></Button>}
        {available("/sales/returns")&&<Button variant="ghost" asChild><Link href="/sales/returns"><RotateCcw/>My returns</Link></Button>}
        {available("/delivery/orders")&&<Button variant="ghost" asChild><Link href="/delivery/orders"><Truck/>Deliveries</Link></Button>}
        {available("/customers/all")&&<Button variant="ghost" asChild><Link href="/customers/all"><Users/>Customers</Link></Button>}
        {available("/customers/all")&&<Button variant="ghost" asChild><Link href="/customers/all/new"><Plus/>Add customer</Link></Button>}
      </div>
    </section>}
    {reportAvailable&&<section className={`${panelStyle} min-w-0`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-lg font-semibold">{seller?"Sales performance":"Seller performance"}</h2>
          <p className="text-sm text-muted-foreground">{range.label} · {range.from} to {range.to} · Pakistan time</p></div>
      </div>
      {[...totals].map(([currency,value])=><dl key={currency} className="grid gap-2 sm:grid-cols-3">
        {[
          {label:"Sales",value:value.sales,icon:Receipt,tone:"bg-sky-500/15 text-sky-500"},
          {label:"Returns",value:value.returns,icon:RotateCcw,tone:"bg-amber-500/15 text-amber-500"},
          {label:"Net revenue",value:formatCurrency(invoiceAmount(value.net),currency),icon:Wallet,tone:"bg-emerald-500/15 text-emerald-500"},
        ].map(({label,value,icon:Icon,tone})=><div key={label} className="flex min-w-0 items-center gap-3 rounded-xl border bg-background/60 p-3 sm:p-4">
          <span className={`grid size-10 shrink-0 place-items-center rounded-lg ${tone}`}><Icon className="size-5"/></span>
          <div className="min-w-0"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="break-words text-lg font-bold tabular-nums">{value}</dd></div>
        </div>)}
      </dl>)}
      <SellerPerformance rows={metrics} people={people.map(person=>({id:person.id,name:person.name}))}
        trend={seller?trend:undefined} hourly={range.from===range.to} range={range}
        path={filterPath??(seller&&!canWrite?`/sellers/${seller.id}/dashboard`:"/dashboard")}
        initialSellers={typeof search.people==="string"?search.people.split(",").filter(Boolean):undefined}
        initialHidden={typeof search.hiddenMetrics==="string"?search.hiddenMetrics.split(",").filter(key=>["sales","returns","net"].includes(key)):undefined}/>
    </section>}
    {seller&&!overviewOnly&&<div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      {available("/sales/all")&&<section className={`${panelStyle} min-w-0`}>
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Recent sales</h2>
          <ActionLink href={canWrite?"/sales/all":`/sales/all?seller=${seller.id}`}>View sales</ActionLink></div>
        <LedgerTable mobileCards title="Recent sales" columns={["Invoice","Customer","Date","Total","Status"]} rows={sales.map(s=>[
          <Link key={s.id} className="font-semibold text-primary hover:underline" href={`/sales/all/${s.id}`}>{s.reference}</Link>,s.customer||"Walk-in",formatDateTime(s.posted_at),formatCurrency(s.total??"0",s.currency),<SaleStatus key="status" status={s.payment_status}/>,
        ])}/>
      </section>}
      <section className={panelStyle}><h2 className="flex items-center gap-2 font-semibold"><ClipboardList className="size-4 text-primary"/>To-do list</h2>
        {canWrite&&<form className="flex gap-2" action={updateSellerTask}>
          <input type="hidden" name="operation" value="add"/><input name="title" required maxLength={240} placeholder="Add a task" aria-label="Task" className={inputStyle}/>
          <Button size="icon" aria-label="Add task"><Plus/></Button>
        </form>}
        {!tasks.length&&<p className="text-sm text-muted-foreground">No tasks yet.</p>}
        <ul className="space-y-2">{tasks.map(task=><li key={task.id} className="flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm">
          <span className={`min-w-0 flex-1 [overflow-wrap:anywhere] ${task.completed?"text-muted-foreground line-through":""}`}>{task.title}</span>
          {canWrite?<form className="flex items-center gap-1" action={updateSellerTask}>
            <input type="hidden" name="id" value={task.id}/>
            <Button name="operation" value="toggle" size="icon" variant="ghost" aria-label={task.completed?"Reopen task":"Complete task"} aria-pressed={task.completed}><Check/></Button>
            <Button name="operation" value="delete" size="icon" variant="ghost" aria-label="Remove task"><Trash2/></Button>
          </form>:<span className="text-xs text-muted-foreground">{task.completed?"Done":"Open"}</span>}
        </li>)}</ul>
      </section>
    </div>}
    {seller&&!overviewOnly&&available("/customers/all")&&<section className={panelStyle}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Recently added customers</h2>
        {canWrite&&<ActionLink href="/customers/all/new"><Plus/>Add customer</ActionLink>}
      </div>
      <LedgerTable mobileCards title="Recently added customers" columns={["Customer","Customer ID","Type","Added"]} rows={customers.map(c=>[
        <Link key={c.id} href={`/customers/all/${c.id}`} className="font-semibold text-primary hover:underline">{c.name}</Link>,
        c.customer_code,c.kind==="pharmacy"?"Pharmacy":"Individual",formatDateTime(c.joined_at),
      ])}/>
    </section>}
  </div>;
}
