import "server-only";
import { developmentConnection } from "@/lib/db/development";
import { businessZone,dateBucket,type TimeRange } from "@/lib/business-period";

export const reportNames={sales:"Sales Report",purchases:"Purchase Report",customers:"Customer Report",inventory:"Inventory Report"} as const;
export type ReportKind=keyof typeof reportNames;
export type AccountRow={
  entry_id:string; sale_id:string; posted:string; reference:string; customer:string; customer_id:string;
  kind:string; currency:string; debit:string; credit:string; method:string|null; balance:string;
};
export type AccountTotals={count:number;opening:string;invoices:string;payments:string;credits:string;payouts:string;closing:string};
export const pageSize=30;

export async function readAccount(range:TimeRange,{customer=null,entry=null,order="desc",offset=0,limit=pageSize}:
  {customer?:string|null;entry?:string|null;order?:"asc"|"desc";offset?:number;limit?:number}={}) {
  const {sql,distributor}=developmentConnection();
  const [result]=await sql`
    WITH scoped AS (
      SELECT e.*,c.name AS customer,(e.posted_at AT TIME ZONE ${businessZone})::date AS day
      FROM customer_account_entries e JOIN distributors d ON d.id=e.distributor_id
      JOIN pos_customers c ON c.id=e.customer_id AND c.distributor_id=e.distributor_id
      WHERE d.code=${distributor} AND (${customer}::uuid IS NULL OR e.customer_id=${customer}::uuid)
        AND e.posted_at<((${range.to}::date+1)::timestamp AT TIME ZONE ${businessZone})
    ), history AS (
      SELECT *,sum(debit-credit) OVER (PARTITION BY customer_id ORDER BY posted_at,sequence,entry_id)::text AS balance
      FROM scoped
    ), summary AS (
      SELECT count(*) FILTER(WHERE day>=${range.from}::date)::int AS count,
        coalesce(sum(debit-credit) FILTER(WHERE day<${range.from}::date),0)::text AS opening,
        coalesce(sum(debit) FILTER(WHERE day>=${range.from}::date AND kind='Invoice'),0)::text AS invoices,
        coalesce(sum(credit) FILTER(WHERE day>=${range.from}::date AND kind='Payment'),0)::text AS payments,
        coalesce(sum(credit) FILTER(WHERE day>=${range.from}::date AND kind IN('Credit note','Reversal')),0)::text AS credits,
        coalesce(sum(debit) FILTER(WHERE day>=${range.from}::date AND kind='Refund payout'),0)::text AS payouts,
        coalesce(sum(debit-credit),0)::text AS closing FROM scoped
    ), page AS (
      SELECT entry_id,sale_id,to_char(posted_at AT TIME ZONE ${businessZone},'YYYY-MM-DD HH24:MI:SS') AS posted,
             reference,customer,customer_id,kind,currency,debit::text,credit::text,method,balance,sequence,posted_at
      FROM history WHERE day>=${range.from}::date AND (${entry}::text IS NULL OR entry_id=${entry})
      ORDER BY CASE WHEN ${order}='asc' THEN posted_at END ASC, CASE WHEN ${order}='asc' THEN sequence END ASC,
               CASE WHEN ${order}='asc' THEN entry_id END ASC,posted_at DESC,sequence DESC,entry_id DESC
      LIMIT ${limit} OFFSET ${offset}
    )
    SELECT (SELECT row_to_json(summary)::text FROM summary) AS totals,
           coalesce((SELECT json_agg(page)::text FROM page),'[]') AS rows`;
  return {totals:JSON.parse(result.totals) as AccountTotals,rows:JSON.parse(result.rows) as AccountRow[]};
}

export type OperationRow={entry_id:string;posted:string;reference:string;kind:string;warehouse:string;detail:string;
  currency:string;net:string;sales:string;purchases:string;quantity:string;lot:string|null};
export async function readOperationRows(kind:Exclude<ReportKind,"customers">,range:TimeRange,offset:number,limit:number) {
  const {sql,distributor}=developmentConnection();
  if(kind==="inventory"){
    return await sql`SELECT l.id::text AS entry_id,to_char(i.posted_at AT TIME ZONE ${businessZone},'YYYY-MM-DD HH24:MI:SS') AS posted,
      coalesce(n.invoice_number,nullif(i.reference,''),left(i.id::text,8)) AS reference,i.kind,w.name AS warehouse,
      m.sku||' · '||m.name AS detail,i.currency,l.quantity_delta::text AS quantity,
      CASE WHEN NOT b.unbatched THEN b.lot_number END AS lot
      FROM inventory_ledger l JOIN distributors d ON d.id=l.distributor_id JOIN inventory_documents i ON i.id=l.document_id
      JOIN warehouses w ON w.id=l.warehouse_id JOIN inventory_cost_layers c ON c.id=l.layer_id
      JOIN inventory_batches b ON b.id=c.batch_id JOIN medicines m ON m.id=b.medicine_id
      LEFT JOIN sale_invoice_numbers n ON n.sale_id=i.id
      WHERE d.code=${distributor} AND i.posted_at>=(${range.from}::date::timestamp AT TIME ZONE ${businessZone})
        AND i.posted_at<((${range.to}::date+1)::timestamp AT TIME ZONE ${businessZone})
      ORDER BY i.posted_at DESC,l.id DESC LIMIT ${limit} OFFSET ${offset}` as OperationRow[];
  }
  return await sql`SELECT e.entry_id,to_char(e.posted_at AT TIME ZONE ${businessZone},'YYYY-MM-DD HH24:MI:SS') AS posted,
    e.reference,e.kind,e.warehouse,e.detail,e.currency,e.net::text,e.sales::text,e.purchases::text
    FROM operations_report_entries e JOIN distributors d ON d.id=e.distributor_id
    WHERE d.code=${distributor} AND e.report=${kind}
      AND e.posted_at>=(${range.from}::date::timestamp AT TIME ZONE ${businessZone})
      AND e.posted_at<((${range.to}::date+1)::timestamp AT TIME ZONE ${businessZone})
    ORDER BY e.posted_at DESC,e.entry_id DESC LIMIT ${limit} OFFSET ${offset}` as OperationRow[];
}

export type ChartPoint={period:string;sales:number;purchases:number;revenue:number};
export async function readReportTrend(range:TimeRange) {
  const {sql,distributor}=developmentConnection();
  const grain=dateBucket(range);
  const interval={hour:"1 hour",day:"1 day",week:"1 week",month:"1 month",year:"1 year"}[grain];
  const label={hour:"HH24:MI",day:"DD Mon",week:"DD Mon",month:"Mon YYYY",year:"YYYY"}[grain];
  return await sql`WITH entries AS (
    SELECT date_trunc(${grain},e.posted_at AT TIME ZONE ${businessZone}) AS bucket,sum(e.sales) AS sales,
      sum(e.purchases) AS purchases,sum(e.net) AS revenue
    FROM operations_report_entries e JOIN distributors d ON d.id=e.distributor_id
    WHERE d.code=${distributor} AND e.posted_at>=(${range.from}::date::timestamp AT TIME ZONE ${businessZone})
      AND e.posted_at<((${range.to}::date+1)::timestamp AT TIME ZONE ${businessZone}) GROUP BY 1
  ) SELECT to_char(b.bucket,${label}) AS period,coalesce(e.sales,0)::float8 AS sales,coalesce(e.purchases,0)::float8 AS purchases,
    coalesce(e.revenue,0)::float8 AS revenue
    FROM generate_series(date_trunc(${grain},${range.from}::date::timestamp),
      date_trunc(${grain},${range.to}::date::timestamp+interval '23 hours'),${interval}::interval) b(bucket)
    LEFT JOIN entries e ON e.bucket=b.bucket ORDER BY b.bucket` as ChartPoint[];
}

export async function readCustomerProfile(id:string) {
  const {sql,distributor}=developmentConnection();
  const [customer]=await sql`SELECT c.id,c.name,c.phone,c.kind,c.group_id,g.name AS group_name,coalesce(g.discount,0)::text AS discount,
    c.delivery_address,c.delivery_lat::text,c.delivery_lng::text,c.archived_at::text
    FROM pos_customers c JOIN distributors d ON d.id=c.distributor_id
    LEFT JOIN pos_customer_groups g ON g.distributor_id=c.distributor_id AND g.id=c.group_id
    WHERE d.code=${distributor} AND c.id=${id}`;
  return customer as import("@/lib/inventory/shop-types").POSCustomer & {archived_at:string|null} | undefined;
}
