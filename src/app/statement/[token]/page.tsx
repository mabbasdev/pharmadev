import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createHash } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { formatCurrency } from "@/lib/utils";
import type { ReportTable } from "@/lib/reporting/format";

export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Customer Statement | PharmaDev",robots:{index:false,follow:false},referrer:"no-referrer"};

export default async function Page({params}:{params:Promise<{token:string}>}) {
  const {token}=await params;
  if(!/^[\w-]{43}$/.test(token)||!process.env.DATABASE_URL)notFound();
  const sql=neon(process.env.DATABASE_URL);
  const hash=createHash("sha256").update(token).digest("hex");
  const [row]=await sql`SELECT l.statement::text FROM customer_statement_links l JOIN pos_customers c
    ON c.distributor_id=l.distributor_id AND c.id=l.customer_id
    WHERE l.token_hash=${hash} AND l.revoked_at IS NULL AND l.expires_at>now() AND c.archived_at IS NULL
      AND NOT EXISTS(SELECT 1 FROM distributor_feature_flags f WHERE f.distributor_id=l.distributor_id
        AND f.feature_key IN('route_customers','route_customers_all','customer_public_statements') AND (f.hidden OR NOT f.enabled))`;
  if(!row)notFound();
  const data=JSON.parse(row.statement) as {name:string;currency:string;range:{from:string;to:string};table:ReportTable;summary:[string,number][]};
  return <main className="mx-auto min-h-screen max-w-6xl space-y-5 px-4 py-8 sm:px-8">
    <header className="border-b pb-5"><p className="font-bold text-primary">PharmaDev</p><h1 className="mt-2 text-2xl font-bold">Customer Statement</h1>
      <p className="mt-1 text-sm text-muted-foreground">{data.name} · {data.range.from} to {data.range.to} (PKT)</p></header>
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {data.summary.map(([label,value])=><div key={label} className="rounded-xl border bg-card p-3"><dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="mt-1 font-semibold">{formatCurrency(value,data.currency)}</dd></div>)}
    </dl>
    <div className="overflow-x-auto rounded-xl border bg-card"><table className="w-full whitespace-nowrap text-left text-sm">
      <thead className="border-b text-xs uppercase tracking-wide text-muted-foreground"><tr>{data.table.columns.map(column=><th key={column} className="p-3">{column}</th>)}</tr></thead>
      <tbody>{data.table.rows.map((values,index)=><tr key={index} className="border-b last:border-0">{values.map((value,i)=><td key={i} className="p-3">{value??"—"}</td>)}</tr>)}</tbody>
    </table>{!data.table.rows.length&&<p className="p-4 text-sm text-muted-foreground">No transactions in this period.</p>}</div>
  </main>;
}
