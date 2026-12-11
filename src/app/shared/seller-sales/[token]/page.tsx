import { notFound } from "next/navigation";
import { readSellerShare } from "@/lib/sellers/data";
import { developmentConnection } from "@/lib/db/development";
import { clientSuspended } from "@/lib/auth/access";
import { readFeatureSettings } from "@/lib/features/settings";
import { routeFeatureState } from "@/lib/features/definitions";
import { formatDateTime,formatCurrency } from "@/lib/utils";
import { LedgerTable } from "../../../(dashboard)/inventory/_ledger/ui";

export const dynamic="force-dynamic";
export const metadata={title:"Seller sales | PharmaDev",robots:{index:false,follow:false},referrer:"no-referrer"};

export default async function SharedSellerSales({params,searchParams}:{params:Promise<{token:string}>;searchParams:Promise<{page?:string}>}){
  if(await clientSuspended()||routeFeatureState("/sales/all",(await readFeatureSettings()).policies)!=="available")notFound();
  const {token}=await params, link=await readSellerShare(token);
  if(!link)notFound();
  const {page}=await searchParams;
  const index=typeof page==="string"&&/^\d{1,5}$/.test(page)?Math.max(1,Number(page)):1;
  const {sql,distributor}=developmentConnection();
  const rows=await sql`SELECT report.reference,report.posted_at::text,report.currency,report.event_type,(report.net+report.tax)::text AS amount
    FROM detailed_sales_report report JOIN inventory_documents sale ON sale.id=report.sale_id
    JOIN distributors d ON d.id=report.distributor_id
    WHERE d.code=${distributor} AND sale.operator_user_id=${link.id}
    ORDER BY report.posted_at DESC,report.document_id DESC LIMIT 51 OFFSET ${(index-1)*50}`;
  return <main className="mx-auto max-w-5xl space-y-5 p-5 sm:p-8">
    <header><p className="font-semibold text-primary">PharmaDev</p><h1 className="text-2xl font-bold">{link.name} · Sales history</h1>
      <p className="text-sm text-muted-foreground">Read-only · Expires {formatDateTime(link.expires_at)}</p></header>
    <LedgerTable title="Seller sales history" columns={["Reference","Date","Activity","Amount"]}
      rows={rows.slice(0,50).map(row=>[row.reference,formatDateTime(row.posted_at),row.event_type,formatCurrency(row.amount,row.currency)])}/>
    <nav className="flex gap-4 text-sm text-primary" aria-label="Sales history pages">
      {index>1&&<a href={`?page=${index-1}`}>Previous</a>}{rows.length>50&&<a href={`?page=${index+1}`}>Next</a>}
    </nav>
  </main>;
}
