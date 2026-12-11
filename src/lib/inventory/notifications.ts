import "server-only";
import { requireWorkspace } from "@/lib/auth/access";
import { developmentConnection } from "@/lib/db/development";
import { featureState,routeFeatureState,type FeaturePolicies } from "@/lib/features/definitions";
import { lotExpiryStatus } from "./expiry";
import { readBatches } from "./ledger";
import { formatCurrency } from "@/lib/utils";

type Connection=ReturnType<typeof developmentConnection>;
export type WorkspaceNotice={
  id:string;title:string;message:string;href:string;kind:"expiry"|"stock"|"sale"|"purchase";
  tone:"critical"|"warning"|"neutral";read:boolean;postedAt?:string;warehouses?:string[];
};
export async function readExpirySettings(connection=developmentConnection()) {
  const {sql,distributor}=connection;
  const [row]=await sql`SELECT coalesce(n.email_enabled,false) AS enabled,coalesce(n.recipient,'') AS recipient,coalesce(n.lead_minutes,n.lead_days*1440,43200)::int AS lead_minutes,coalesce(n.repeat_minutes,1440)::int AS repeat_minutes,coalesce(n.stock_email_enabled,false) AS stock_email,coalesce(n.stock_in_app,true) AS stock_in_app
    FROM distributors d LEFT JOIN expiry_notification_settings n ON n.distributor_id=d.id WHERE d.code=${distributor}`;
  return (row??{enabled:false,recipient:"",lead_minutes:43200,repeat_minutes:1440,stock_email:false,stock_in_app:true}) as {enabled:boolean;recipient:string;lead_minutes:number;repeat_minutes:number;stock_email:boolean;stock_in_app:boolean};
}
export async function readExpiryNotices(lead:number,connection?:Connection,knownBatches?:Awaited<ReturnType<typeof readBatches>>):Promise<WorkspaceNotice[]> {
  const batches=knownBatches??await readBatches(undefined,connection);
  return batches.filter(batch=>Number(batch.physical)>0||Number(batch.in_transit)>0).flatMap(batch=>{
    const expiry=lotExpiryStatus(batch.expiry_cutoff,lead);
    if(expiry.minutes>lead)return [];
    const available=Number(batch.physical),transit=Number(batch.in_transit);
    return [{id:`expiry:${batch.id}:${batch.expiry_cutoff}:${expiry.level}`,title:`${batch.medicine} · ${batch.lot_number}`,
      message:`${expiry.message} · ${available} on hand${transit?` · ${transit} in transit`:""}`,
      postedAt:new Date(Date.parse(batch.expiry_cutoff)-(expiry.level==="expired"?0:Math.min(expiry.level==="critical"?1440:lead,lead))*60000).toISOString(),
      warehouses:batch.warehouse_names,href:`/inventory/expiry/${batch.id}`,kind:"expiry",tone:expiry.level==="soon"?"warning":"critical",read:false} satisfies WorkspaceNotice];
  });
}

export async function readWorkspaceNotifications(policies:FeaturePolicies) {
  const {sql,distributor}=developmentConnection();
  const available=(path:string)=>routeFeatureState(path,policies)==="available";
  const {user,seller}=await requireWorkspace();
  const settings=seller?null:await readExpirySettings();
  const salePath=available("/sales/all")?"/sales/all":available("/sales/invoices")?"/sales/invoices":null;
  const [expiry,stock,sales,purchases,earlierSales]=await Promise.all([
    settings&&available("/inventory/expiry")?readExpiryNotices(settings.lead_minutes):[],
    settings&&available("/inventory/stock")&&settings.stock_in_app&&featureState("stock_in_app_alerts",policies)==="available"?readStockNotices(settings.repeat_minutes,undefined,true):[],
    salePath?sql`SELECT i.id,n.invoice_number AS reference,i.posted_at::text,i.currency,i.result->>'total' AS total,i.operator_name,
      notice.read_at IS NOT NULL AS read FROM pharmadev_sale_notices notice JOIN inventory_documents i ON i.id=notice.sale_id
      JOIN distributors d ON d.id=i.distributor_id JOIN sale_invoice_numbers n ON n.sale_id=i.id
      WHERE d.code=${distributor} AND notice.recipient_id=${user.id} AND (NOT ${seller} OR i.operator_user_id=${user.id})
      ORDER BY notice.created_at DESC,notice.sale_id DESC LIMIT 50`:[],
    !seller&&available("/purchases/goods-received")?sql`SELECT e.document_id,e.reference,e.kind,e.purchases::text,e.currency,e.posted_at::text FROM operations_report_entries e
      JOIN distributors d ON d.id=e.distributor_id WHERE d.code=${distributor} AND e.report='purchases' ORDER BY e.posted_at DESC LIMIT 10`:[],
    !seller&&salePath?sql`SELECT i.id,n.invoice_number AS reference,i.posted_at::text,i.currency,i.result->>'total' AS total,i.operator_name
      FROM sale_invoice_numbers n JOIN inventory_documents i ON i.id=n.sale_id JOIN distributors d ON d.id=i.distributor_id
      WHERE d.code=${distributor} AND n.archived_at IS NULL AND NOT EXISTS(SELECT FROM pharmadev_sale_notices notice WHERE notice.sale_id=i.id)
      ORDER BY i.posted_at DESC LIMIT 10`:[],
  ]);
  const notices:WorkspaceNotice[]=[
    ...expiry,
    ...stock,
    ...sales.map(s=>({id:`sale:${s.id}`,title:`New sale · ${s.reference}`,
      message:`${s.operator_name||"PharmaDev"} · ${formatCurrency(s.total??"0",s.currency)} · Sale ID ${s.id}`,
      postedAt:s.posted_at,href:`${salePath}/${s.id}`,kind:"sale",tone:"neutral",read:Boolean(s.read)} as const)),
    ...earlierSales.map(s=>({id:`prior-sale:${s.id}`,title:s.reference,
      message:`Sale posted · ${formatCurrency(s.total??"0",s.currency)} · Sale ID ${s.id}`,
      postedAt:s.posted_at,href:`${salePath}/${s.id}`,kind:"sale",tone:"neutral",read:false} as const)),
    ...purchases.map(r=>({id:`purchase:${r.document_id}`,title:r.reference,message:`${r.kind==="Purchase receipt"?"Purchase received":r.kind} · ${formatCurrency(r.purchases,r.currency)}`,
      postedAt:r.posted_at,href:r.kind==="Purchase receipt"?`/purchases/goods-received/${r.document_id}`:available("/purchases/returns")?`/purchases/returns/${r.document_id}`:"/purchases/goods-received",kind:"purchase",tone:"neutral",read:false} as const)),
  ];
  if(seller||!notices.length)return notices;
  const rows=await sql`SELECT n.alert_key FROM workspace_notification_reads n JOIN distributors d ON d.id=n.distributor_id
    WHERE d.code=${distributor} AND n.alert_key=ANY(${notices.map(notice=>notice.id.replace(/^prior-sale:/,"sale:"))}::text[])`;
  const seen=new Set(rows.map(row=>row.alert_key));
  return notices.map(notice=>({...notice,read:notice.id.startsWith("sale:")?notice.read:seen.has(notice.id.replace(/^prior-sale:/,"sale:"))})).sort((a,b)=>(b.postedAt??"").localeCompare(a.postedAt??""));
}

export async function readStockNotices(repeat:number,connection:Connection=developmentConnection(),trackInApp=false):Promise<WorkspaceNotice[]> {
  const {sql,distributor}=connection;
  const rows=trackInApp?await sql`SELECT tick.medicine_id AS id,tick.name,tick.quantity,tick.threshold AS low_stock_threshold,tick.started_at::text
    FROM distributors d CROSS JOIN LATERAL refresh_stock_alert_cycles(d.id,${repeat}) tick WHERE d.code=${distributor}`:
    await sql`WITH totals AS (
      SELECT m.id,m.distributor_id,m.name,m.low_stock_threshold,coalesce(sum(s.quantity),0)::int AS quantity
      FROM medicines m JOIN distributors d ON d.id=m.distributor_id LEFT JOIN inventory_saleable_stock s
        ON s.distributor_id=m.distributor_id AND s.medicine_id=m.id
      WHERE d.code=${distributor} AND m.archived_at IS NULL AND m.status='active'
      GROUP BY m.id HAVING coalesce(sum(s.quantity),0)<=m.low_stock_threshold
    )
    SELECT t.*,ARRAY(
      SELECT DISTINCT w.name FROM warehouses w
      WHERE w.distributor_id=t.distributor_id AND w.active AND (
        EXISTS(SELECT 1 FROM medicine_warehouse_stock mws WHERE mws.distributor_id=t.distributor_id AND mws.medicine_id=t.id AND mws.warehouse_id=w.id)
        OR EXISTS(SELECT 1 FROM inventory_ledger g JOIN inventory_cost_layers l ON (l.distributor_id,l.id)=(g.distributor_id,g.layer_id)
          JOIN inventory_batches b ON (b.distributor_id,b.id)=(l.distributor_id,l.batch_id)
          WHERE g.distributor_id=t.distributor_id AND g.warehouse_id=w.id AND b.medicine_id=t.id)
      ) ORDER BY w.name
    ) AS warehouses FROM totals t ORDER BY quantity,name`;
  return rows.map(row=>{
    const empty=row.quantity===0;
    return {id:`stock:${row.id}:${empty?"out":"low"}:${row.started_at??"digest"}`,title:row.name,
      message:empty?"Out of stock":`Low stock · ${row.quantity} saleable units (threshold ${row.low_stock_threshold})`,
      warehouses:row.warehouses,postedAt:row.started_at??undefined,href:"/inventory/stock",kind:"stock",tone:empty?"critical":"warning",read:false};
  });
}
