import "server-only";

import { randomUUID } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import nodemailer from "nodemailer";
import { featureState,routeFeatureState,type FeaturePolicies } from "@/lib/features/definitions";
import { localDay } from "@/lib/business-period";
import { readExpiryNotices,readExpirySettings,readStockNotices } from "@/lib/inventory/notifications";
import { renderAlertDigest } from "@/lib/inventory/alert-digest";
import { alertMailSettings } from "@/lib/inventory/alert-mail";

export async function deliverAlertDigest(test = false) {
  const mail=alertMailSettings(),url=process.env.DATABASE_URL;
  if(!mail?.sender||!url)return Response.json({state:"missing-email-configuration"},{status:503});
  const sql=neon(url),distributor="primary-distributor",connection={sql,distributor};
  const [tenant]=await sql`SELECT id,name FROM distributors WHERE code=${distributor}`;
  if(!tenant)return Response.json({state:"disabled"});
  const flags=await sql`SELECT feature_key,hidden,enabled FROM distributor_feature_flags WHERE distributor_id=${tenant.id} AND (hidden OR NOT enabled)`;
  const policies:FeaturePolicies=Object.fromEntries(flags.map(row=>[row.feature_key,{hidden:row.hidden,enabled:row.enabled}]));
  const routeAvailable=(path:string)=>routeFeatureState(path,policies)==="available";
  const available=(key:string)=>featureState(key,policies)==="available";
  if(!routeAvailable("/notifications"))return Response.json({state:"disabled"});
  const settings=await readExpirySettings(connection);
  if(!settings.recipient)return Response.json({state:"disabled"});
  const expiryEnabled=settings.enabled&&available("expiry_email_alerts")&&routeAvailable("/inventory/expiry");
  const stockEnabled=settings.stock_email&&available("stock_email_alerts")&&routeAvailable("/inventory/stock");
  if(!expiryEnabled&&!stockEnabled)return Response.json({state:"disabled"});
  if (!test) {
    const [recent] = await sql`SELECT 1 FROM workspace_alert_email_attempts
      WHERE distributor_id=${tenant.id}
      AND attempted_at>now()-make_interval(mins=>${settings.repeat_minutes}::int)`;
    if (recent) return Response.json({state:"already-attempted"});
  }
  const [expiry,stock]=await Promise.all([
    expiryEnabled?readExpiryNotices(settings.lead_minutes,connection):[],
    stockEnabled?readStockNotices(settings.repeat_minutes,connection):[],
  ]);
  const notices=[...expiry,...stock];

  const {sender,options}=mail;
  async function sendDigest(){
    const transport=typeof options==="string"?nodemailer.createTransport(options):nodemailer.createTransport(options);
    const digest=renderAlertDigest({workspace:String(tenant.name),date:localDay(),notices,test});
    await transport.sendMail({from:sender,to:settings.recipient,...digest});
  }

  if(test){
    try{
      await sendDigest();
      return Response.json({state:"test-sent",notices:notices.length});
    }catch{return Response.json({state:"delivery-unconfirmed"},{status:502});}
  }
  if(!notices.length)return Response.json({state:"no-alerts"});
  const attempt=randomUUID();
  const [claimed]=await sql`INSERT INTO workspace_alert_email_attempts(distributor_id,attempt,attempted_at)
    VALUES(${tenant.id},${attempt},now()) ON CONFLICT(distributor_id) DO UPDATE
    SET attempt=excluded.attempt,attempted_at=excluded.attempted_at,delivered_at=NULL
    WHERE workspace_alert_email_attempts.attempted_at<=now()-make_interval(mins=>${settings.repeat_minutes}::int) RETURNING attempt`;
  if(!claimed)return Response.json({state:"already-attempted"});
  try{
    await sendDigest();
    await sql`UPDATE workspace_alert_email_attempts SET delivered_at=now() WHERE distributor_id=${tenant.id} AND attempt=${attempt}`;
    return Response.json({state:"sent",notices:notices.length});
  }catch{
    return Response.json({state:"delivery-unconfirmed"},{status:502});
  }
}
