import { Ellipsis, ExternalLink, Wallet } from "lucide-react";
import { requireStaff } from "@/lib/auth/access";
import { developmentConnection } from "@/lib/db/development";
import { Button } from "@/components/ui/button";
import Link from "@/components/ui/feature-link";
import { SearchInput } from "@/components/ui/search-input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { formatCurrency } from "@/lib/utils";
import { ActionLink,Header,LedgerTable,tableTheme } from "../../../inventory/_ledger/ui";
import { pageOffset,requireInventoryProject } from "../../../inventory/_ledger/page-data";
import { popupItem,popupSurface } from "../../../inventory/medicines/catalog-fields";

const path="/customers/transactions/receivables";

export default async function Page({searchParams}:{searchParams:Promise<{q?:string;page?:string}>}) {
  await requireStaff();
  await requireInventoryProject();
  const search=await searchParams;
  const q=typeof search.q==="string"?search.q.trim().slice(0,160):"";
  const offset=pageOffset(search.page);
  const {sql,distributor}=developmentConnection();
  const rows=await sql`SELECT c.id,c.customer_code,c.phone,coalesce(c.name,'Customer unavailable') AS name,
    i.currency,count(*)::int AS invoices,sum(a.total-a.paid)::text AS due
    FROM pos_adjusted_accounts a JOIN distributors d ON d.id=a.distributor_id
    JOIN inventory_documents i ON (i.distributor_id,i.id)=(a.distributor_id,a.id)
    LEFT JOIN pos_customers c ON c.distributor_id=a.distributor_id AND c.id::text=i.details->>'customerId'
    WHERE d.code=${distributor} AND a.total>a.paid
      AND NOT EXISTS(SELECT 1 FROM sale_reversals r WHERE r.distributor_id=a.distributor_id AND r.sale_id=a.id)
      AND (${q}='' OR strpos(lower(concat_ws(' ',c.name,c.customer_code,c.phone)),lower(${q}))>0)
    GROUP BY c.id,c.customer_code,c.phone,c.name,i.currency
    ORDER BY lower(coalesce(c.name,'Customer unavailable')),c.id,i.currency
    LIMIT 51 OFFSET ${offset}` as {id:string|null;customer_code:string|null;phone:string|null;name:string;currency:string;invoices:number;due:string}[];
  const pageHref=(page:number)=>`${path}?${new URLSearchParams({q,page:String(page)})}`;
  return <main className="space-y-5">
    <Header title="Customer Receivables" description="Unpaid invoice balances after posted payments and credits."
      actions={<ActionLink href="/customers/transactions">Customer transactions</ActionLink>}/>
    <form action={path} className="flex flex-wrap gap-3 rounded-xl border bg-card p-3">
      <SearchInput aria-label="Search receivables" placeholder="Search customer name, ID or phone" name="q" defaultValue={q} maxLength={160} className="min-w-40 flex-1"/>
      <Button type="submit" variant="outline">Search</Button>
    </form>
    <LedgerTable title="Outstanding customer balances" mobileCards columns={["Customer","Customer ID","Phone","Open invoices","Amount due","Actions"]}
      rows={rows.slice(0,50).map(row=>[
        row.id?<Link key="customer" href={`/customers/all/${row.id}`} className="font-semibold text-primary hover:underline">{row.name}</Link>:row.name,
        row.customer_code||"—",row.phone||"—",row.invoices,
        <span key="due" className="font-semibold tabular-nums">{formatCurrency(row.due,row.currency)}</span>,
        <DropdownMenu key="actions"><DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className={tableTheme.trigger} aria-label={`Actions for ${row.name}`}><Ellipsis/></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className={popupSurface}>
            {row.id&&<DropdownMenuItem asChild className={popupItem}><Link href={`/customers/all/${row.id}`}><ExternalLink/>Open customer profile</Link></DropdownMenuItem>}
            <DropdownMenuItem asChild className={popupItem}><Link href={row.id?`/customers/all/${row.id}#customer-transactions`:"/customers/transactions"}><Wallet/>View account ledger</Link></DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>,
      ])}/>
    {(offset>0||rows.length>50)&&<nav aria-label="Receivables pages" className="flex gap-2">
      {offset>0&&<ActionLink href={pageHref(offset/50)}>Previous</ActionLink>}
      {rows.length>50&&<ActionLink href={pageHref(offset/50+2)}>Next</ActionLink>}
    </nav>}
  </main>;
}
