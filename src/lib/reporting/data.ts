import "server-only";
import { currentAccess,sellerScope } from "@/lib/auth/access";
import { developmentConnection } from "@/lib/db/development";
import { businessZone,dateBucket,type TimeRange } from "@/lib/business-period";

export const reportNames={sales:"Sales Report",purchases:"Purchase Report",customers:"Customer Report",inventory:"Inventory Report"} as const;
export type ReportKind=keyof typeof reportNames;
export type AccountRow={
  entry_id:string; sale_id:string; posted:string; reference:string; customer:string; customer_id:string;
  kind:string; currency:string; debit:string; credit:string; method:string|null; balance:string; refund_id?:string|null; can_collect?:boolean;
};
export type AccountTotals={count:number;opening:string;invoices:string;payments:string;credits:string;payouts:string;closing:string;receivable:string;refundable:string};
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
    ), balances AS (
      SELECT customer_id,sum(debit-credit) AS balance FROM scoped GROUP BY customer_id
    ), summary AS (
      SELECT (SELECT coalesce(sum(greatest(balance,0)),0)::text FROM balances) AS receivable,
        (SELECT coalesce(sum(greatest(-balance,0)),0)::text FROM balances) AS refundable,
        count(*) FILTER(WHERE day>=${range.from}::date)::int AS count,
        coalesce(sum(debit-credit) FILTER(WHERE day<${range.from}::date),0)::text AS opening,
        coalesce(sum(debit) FILTER(WHERE day>=${range.from}::date AND kind='Invoice'),0)::text AS invoices,
        coalesce(sum(credit) FILTER(WHERE day>=${range.from}::date AND kind='Payment'),0)::text AS payments,
        coalesce(sum(credit) FILTER(WHERE day>=${range.from}::date AND kind IN('Credit note','Reversal','Invoice revision')),0)::text AS credits,
        coalesce(sum(debit) FILTER(WHERE day>=${range.from}::date AND kind='Refund payout'),0)::text AS payouts,
        coalesce(sum(debit-credit),0)::text AS closing FROM scoped
    ), page AS (
      SELECT entry_id,sale_id,to_char(posted_at AT TIME ZONE ${businessZone},'YYYY-MM-DD HH24:MI:SS') AS posted,
             reference,customer,customer_id,kind,currency,debit::text,credit::text,method,balance,sequence,posted_at,
             CASE WHEN kind IN ('Credit note','Refund payout') THEN
                 (SELECT r.id::text FROM pos_item_refunds r WHERE entry_id LIKE r.id::text||':%' LIMIT 1)
             END AS refund_id,
             EXISTS(SELECT 1 FROM pos_adjusted_accounts a WHERE a.id=history.sale_id AND NOT a.fully_returned AND a.total>a.paid
               AND NOT EXISTS(SELECT 1 FROM sale_reversals r WHERE r.sale_id=a.id)
               AND EXISTS(SELECT 1 FROM sale_invoice_numbers n WHERE n.sale_id=a.id AND n.archived_at IS NULL)) AS can_collect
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
  currency:string;net:string;sales:string;purchases:string;quantity:string;lot:string|null;seller_name?:string|null};
export async function readOperationRows(kind:Exclude<ReportKind,"customers">,range:TimeRange,offset:number,limit:number) {
  const {sql,distributor}=developmentConnection();
  if(kind==="inventory"){
    return await sql`SELECT l.id::text AS entry_id,to_char(i.posted_at AT TIME ZONE ${businessZone},'YYYY-MM-DD HH24:MI:SS') AS posted,
      coalesce(n.invoice_number,nullif(i.reference,''),left(i.id::text,8)) AS reference,i.kind,w.name AS warehouse,
      m.sku||' · '||m.name AS detail,i.currency,l.quantity_delta::text AS quantity,
      CASE WHEN i.kind='sale' THEN coalesce(i.operator_name,n.sales_snapshot->>'issuer','Historical activity')
        WHEN i.kind='sale_reversal' THEN coalesce(original.operator_name,original_number.sales_snapshot->>'issuer','Historical activity') END AS seller_name,
      CASE WHEN NOT b.unbatched THEN b.lot_number END AS lot
      FROM inventory_ledger l JOIN distributors d ON d.id=l.distributor_id JOIN inventory_documents i ON i.id=l.document_id
      JOIN warehouses w ON w.id=l.warehouse_id JOIN inventory_cost_layers c ON c.id=l.layer_id
      JOIN inventory_batches b ON b.id=c.batch_id JOIN medicines m ON m.id=b.medicine_id
      LEFT JOIN sale_invoice_numbers n ON n.sale_id=i.id
      LEFT JOIN sale_reversals reversal ON reversal.document_id=i.id
      LEFT JOIN pos_item_refunds refund ON refund.id=i.id
      LEFT JOIN inventory_documents original ON original.id=coalesce(refund.sale_id,reversal.sale_id)
      LEFT JOIN sale_invoice_numbers original_number ON original_number.sale_id=original.id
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

export async function readCustomerProfile(id:string,includeAvatar=false) {
  const {sql,distributor}=developmentConnection();
  const [customer]=await sql`SELECT c.id,c.customer_code,c.license_number,c.license_expires_on::text,c.contact_email,c.contact_name,c.name,c.phone,c.kind,c.group_id,g.name AS group_name,coalesce(g.discount,0)::text AS discount,
    c.delivery_address,c.delivery_lat::text,c.delivery_lng::text,c.archived_at::text,c.deleted_at::text,c.notes,CASE WHEN ${includeAvatar} THEN c.avatar ELSE '' END AS avatar
    FROM pos_customers c JOIN distributors d ON d.id=c.distributor_id
    LEFT JOIN pos_customer_groups g ON g.distributor_id=c.distributor_id AND g.id=c.group_id
    WHERE d.code=${distributor} AND c.id=${id}`;
  return customer as import("@/lib/inventory/shop-types").POSCustomer & {archived_at:string|null;deleted_at:string|null;notes:string;avatar:string} | undefined;
}

export type SalesReportFilters={seller:string;query:string;warehouse:string;event:string;shipment:string;sort:"latest"|"earliest"|"warehouse"};
export type SalesReportRow=OperationRow&{shipment:string;reason:string;sale_id:string;refund_id:string|null;tax:string;cost:string|null;seller_name:string;supplier_names:string|null};
export async function readSalesReport(range:TimeRange,filters:SalesReportFilters,offset:number,limit:number) {
  const {sql,distributor}=developmentConnection();
  const scope=await sellerScope(),viewer=(await currentAccess())?.user.id??null;
  const selected=scope??filters.seller;
  const [result]=await sql`
    WITH scoped AS (
      SELECT e.*,CASE WHEN ${scope}::text IS NULL THEN e.cost ELSE NULL END AS visible_cost,
        coalesce(original.operator_name,n.sales_snapshot->>'issuer',u.name,'Historical activity')
        ||CASE WHEN ${scope}::text IS NULL AND original.operator_user_id=${viewer} THEN ' (You)' ELSE '' END AS seller_name,
        (SELECT string_agg(DISTINCT source.name,', ' ORDER BY source.name)
          FROM jsonb_each_text(CASE WHEN n.sales_snapshot ? 'suppliers' THEN n.sales_snapshot->'suppliers'
            ELSE sale_line_supplier_names(e.distributor_id,e.sale_id) END) source(layer,name)) AS supplier_names
      FROM detailed_sales_report e JOIN distributors d ON d.id=e.distributor_id
      JOIN inventory_documents original ON (original.distributor_id,original.id)=(e.distributor_id,e.sale_id)
      LEFT JOIN sale_invoice_numbers n ON n.sale_id=original.id
      LEFT JOIN pharmadev_auth_user u ON u.id=original.operator_user_id
      WHERE d.code=${distributor} AND (${selected}='all' OR original.operator_user_id=${selected})
        AND e.posted_at>=${range.from}::date::timestamp AT TIME ZONE ${businessZone}
        AND e.posted_at<(${range.to}::date+1)::timestamp AT TIME ZONE ${businessZone}
        AND (${filters.warehouse}='all' OR e.warehouse_code=${filters.warehouse})
        AND (${filters.event}='all' OR e.event_type=${filters.event})
        AND (${filters.shipment}='all' OR e.shipment=${filters.shipment})
        AND (${filters.query}='' OR strpos(lower(concat_ws(' ',e.reference,e.reason,e.customer_name,original.operator_name,n.sales_snapshot->>'issuer',u.name)),lower(${filters.query}))>0)
    ), totals AS (
      SELECT currency,count(*)::int AS entries,coalesce(sum(sales),0)::text AS sales,
        coalesce(sum(-least(net,0)),0)::text AS credits,sum(net)::text AS net,sum(tax)::text AS tax,sum(net-visible_cost)::text AS profit
      FROM scoped GROUP BY currency ORDER BY currency
    ), page AS (
      SELECT entry_id,to_char(posted_at AT TIME ZONE ${businessZone},'YYYY-MM-DD HH24:MI:SS') AS posted,
        reference,event_type AS kind,warehouse,customer_name AS detail,currency,net::text,shipment,reason,sale_id,refund_id,
        seller_name,supplier_names,tax::text,visible_cost::text AS cost FROM scoped ORDER BY CASE WHEN ${filters.sort}='warehouse' THEN warehouse_code END,
        CASE WHEN ${filters.sort}='earliest' THEN posted_at END ASC,posted_at DESC,entry_id DESC LIMIT ${limit} OFFSET ${offset}
    )
    SELECT coalesce((SELECT json_agg(totals)::text FROM totals),'[]') AS totals,
      coalesce((SELECT json_agg(page)::text FROM page),'[]') AS rows`;
  return {rows:JSON.parse(result.rows) as SalesReportRow[],totals:JSON.parse(result.totals) as
    {currency:string;entries:number;sales:string;credits:string;net:string;tax:string;profit:string}[]};
}

export async function readReportWarehouses() {
  const {sql,distributor}=developmentConnection();
  return await sql`SELECT w.code,w.name FROM warehouses w JOIN distributors d ON d.id=w.distributor_id
    WHERE d.code=${distributor} ORDER BY w.code` as {code:string;name:string}[];
}

export async function readOperationTotals(kind:"inventory"|"purchases",range:TimeRange):Promise<[string,number][]> {
  const {sql,distributor}=developmentConnection();
  if(kind==="inventory"){
    const [totals]=await sql`SELECT count(*)::int AS entries,coalesce(sum(greatest(l.quantity_delta,0)),0)::text AS incoming,
      coalesce(sum(-least(l.quantity_delta,0)),0)::text AS outgoing FROM inventory_ledger l
      JOIN distributors d ON d.id=l.distributor_id JOIN inventory_documents i ON i.id=l.document_id
      WHERE d.code=${distributor} AND i.posted_at>=${range.from}::date::timestamp AT TIME ZONE ${businessZone}
        AND i.posted_at<(${range.to}::date+1)::timestamp AT TIME ZONE ${businessZone}`;
    return [["Movements",totals.entries],["Units added",Number(totals.incoming)],["Units removed",Number(totals.outgoing)]];
  }
  const totals=await sql`SELECT e.currency,count(*) FILTER (WHERE e.kind='Purchase receipt')::int AS receipts,sum(e.purchases)::text AS amount FROM operations_report_entries e
    JOIN distributors d ON d.id=e.distributor_id WHERE d.code=${distributor} AND e.report='purchases'
    AND e.posted_at>=${range.from}::date::timestamp AT TIME ZONE ${businessZone}
    AND e.posted_at<(${range.to}::date+1)::timestamp AT TIME ZONE ${businessZone} GROUP BY e.currency ORDER BY e.currency`;
  return [["Receipts",totals.reduce((count,row)=>count+row.receipts,0)],...totals.map(row=>[`Net purchase cost (${row.currency})`,Number(row.amount)] as [string,number])];
}
