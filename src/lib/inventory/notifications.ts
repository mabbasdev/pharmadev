import "server-only";
import { developmentConnection } from "@/lib/db/development";
import { routeFeatureState,type FeaturePolicies } from "@/lib/features/definitions";
import { expiryMessage,expiryStatus } from "./expiry";
import { readBatches,readInventoryDocuments } from "./ledger";
import { formatCurrency } from "@/lib/utils";

type Connection=ReturnType<typeof developmentConnection>;
export type WorkspaceNotice={
  id:string;title:string;message:string;href:string;kind:"expiry"|"stock"|"sale"|"purchase";
  tone:"critical"|"warning"|"neutral";read:boolean;
};
export async function readExpirySettings(connection=developmentConnection()) {
  const {sql,distributor}=connection;
  const [row]=await sql`SELECT coalesce(n.email_enabled,false) AS enabled,coalesce(n.recipient,'') AS recipient,coalesce(n.lead_days,30)::int AS lead_days
    FROM distributors d LEFT JOIN expiry_notification_settings n ON n.distributor_id=d.id WHERE d.code=${distributor}`;
  return (row??{enabled:false,recipient:"",lead_days:30}) as {enabled:boolean;recipient:string;lead_days:number};
}
export async function readExpiryNotices(lead:number,connection:Connection=developmentConnection()):Promise<WorkspaceNotice[]> {
  const batches=await readBatches(undefined,connection);
  return batches.filter(batch=>Number(batch.physical)>0||Number(batch.in_transit)>0).flatMap(batch=>{
    const expiry=expiryStatus(batch.expires_on,lead);
    if(expiry.days>lead)return [];
    const available=Number(batch.physical),transit=Number(batch.in_transit);
    return [{id:`expiry:${batch.id}:${batch.expires_on}:${expiry.level}`,title:`${batch.medicine} · ${batch.lot_number}`,
      message:`${expiryMessage(expiry.days)} · ${available} on hand${transit?` · ${transit} in transit`:""}`,
      href:`/inventory/expiry/${batch.id}`,kind:"expiry",tone:expiry.level==="soon"?"warning":"critical",read:false} satisfies WorkspaceNotice];
  });
}

export async function readWorkspaceNotifications(policies:FeaturePolicies) {
  const {sql,distributor}=developmentConnection();
  const available=(path:string)=>routeFeatureState(path,policies)==="available";
  const [expiry,stock,sales,purchases]=await Promise.all([
    available("/inventory/expiry")?readExpirySettings().then(settings=>readExpiryNotices(settings.lead_days)):[],
    available("/inventory/stock")?sql`SELECT m.id,m.name,coalesce(sum(s.quantity),0)::int AS quantity
      FROM medicines m JOIN distributors d ON d.id=m.distributor_id LEFT JOIN inventory_saleable_stock s
      ON s.distributor_id=m.distributor_id AND s.medicine_id=m.id
      WHERE d.code=${distributor} AND m.archived_at IS NULL AND m.status='active'
      GROUP BY m.id HAVING count(s.medicine_id)>0 AND coalesce(sum(s.quantity),0)<=m.low_stock_threshold
      ORDER BY quantity,m.name LIMIT 25`:[],
    available("/sales/all")?readInventoryDocuments("sale"):[],
    available("/purchases/goods-received")?sql`SELECT e.document_id,e.reference,e.detail,e.purchases::text,e.currency FROM operations_report_entries e
      JOIN distributors d ON d.id=e.distributor_id WHERE d.code=${distributor} AND e.report='purchases' ORDER BY e.posted_at DESC LIMIT 10`:[],
  ]);
  const notices:WorkspaceNotice[]=[
    ...expiry,
    ...stock.map(m=>({id:`stock:${m.id}:${m.quantity}`,title:m.name,message:`${m.quantity} saleable units remaining`,
      href:"/inventory/stock",kind:"stock",tone:"warning",read:false} as const)),
    ...sales.slice(0,10).map(s=>({id:`sale:${s.id}`,title:s.reference,message:`Sale posted · ${formatCurrency(s.total??"0",s.currency)}`,
      href:`/sales/all/${s.id}`,kind:"sale",tone:"neutral",read:false} as const)),
    ...purchases.map(r=>({id:`purchase:${r.document_id}`,title:r.reference,message:`Purchase received · ${formatCurrency(r.purchases,r.currency)}`,
      href:"/purchases/goods-received",kind:"purchase",tone:"neutral",read:false} as const)),
  ];
  if(!notices.length)return notices;
  const rows=await sql`SELECT n.alert_key FROM workspace_notification_reads n JOIN distributors d ON d.id=n.distributor_id
    WHERE d.code=${distributor} AND n.alert_key=ANY(${notices.map(notice=>notice.id)}::text[])`;
  const seen=new Set(rows.map(row=>row.alert_key));
  return notices.map(notice=>({...notice,read:seen.has(notice.id)}));
}
