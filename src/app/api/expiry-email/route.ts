import { randomUUID,timingSafeEqual } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import nodemailer from "nodemailer";
import { featureState,routeFeatureState,type FeaturePolicies } from "@/lib/features/definitions";
import { localDay } from "@/lib/business-period";
import { readExpiryNotices,readExpirySettings,readStockNotices } from "@/lib/inventory/notifications";
import { alertMailSettings } from "@/lib/inventory/alert-mail";

export const runtime="nodejs";
export async function POST(request:Request) {
  const secret=process.env.EXPIRY_CRON_SECRET;
  const supplied=Buffer.from(request.headers.get("authorization")??"");
  const expected=Buffer.from(`Bearer ${secret??""}`);
  if(!secret||secret.length<24||supplied.length!==expected.length||!timingSafeEqual(supplied,expected))
    return new Response(null,{status:401});
  const mail=alertMailSettings(),url=process.env.DATABASE_URL;
  if(!mail?.sender||!url)return Response.json({state:"missing-email-configuration"},{status:503});
  const sql=neon(url),distributor="primary-distributor",connection={sql,distributor};
  const [tenant]=await sql`SELECT id FROM distributors WHERE code=${distributor}`;
  if(!tenant)return Response.json({state:"disabled"});
  const flags=await sql`SELECT feature_key,hidden,enabled FROM distributor_feature_flags WHERE distributor_id=${tenant.id} AND (hidden OR NOT enabled)`;
  const policies:FeaturePolicies=Object.fromEntries(flags.map(row=>[row.feature_key,{hidden:row.hidden,enabled:row.enabled}]));
  const routeAvailable=(path:string)=>routeFeatureState(path,policies)==="available";
  const available=(key:string)=>featureState(key,policies)==="available";
  if(!routeAvailable("/notifications"))return Response.json({state:"disabled"});
  const settings=await readExpirySettings(connection);
  if(!settings.recipient)return Response.json({state:"disabled"});
  const [expiry,stock]=await Promise.all([
    settings.enabled&&available("expiry_email_alerts")&&routeAvailable("/inventory/expiry")?readExpiryNotices(settings.lead_minutes,connection):[],
    settings.stock_email&&available("stock_email_alerts")&&routeAvailable("/inventory/stock")?readStockNotices(settings.repeat_minutes,connection):[],
  ]);
  const notices=[...expiry,...stock];
  const test=new URL(request.url).searchParams.get("test")==="1";
  if(test){
    if(!(settings.enabled&&available("expiry_email_alerts")&&routeAvailable("/inventory/expiry"))&&
       !(settings.stock_email&&available("stock_email_alerts")&&routeAvailable("/inventory/stock")))
      return Response.json({state:"disabled"});
    try{
      const transport=typeof mail.options==="string"?nodemailer.createTransport(mail.options):nodemailer.createTransport(mail.options);
      await transport.sendMail({from:mail.sender,to:settings.recipient,subject:"PharmaDev test email",
        text:notices.length?notices.map(notice=>`${notice.title} — ${notice.message}`).join("\n"):
          "PharmaDev sent this test email successfully. There are no active inventory alerts right now."});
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
    const transport=typeof mail.options==="string"?nodemailer.createTransport(mail.options):nodemailer.createTransport(mail.options);
    await transport.sendMail({from:mail.sender,to:settings.recipient,subject:`PharmaDev inventory alerts · ${localDay()}`,
      text:notices.map(notice=>`${notice.title} — ${notice.message}`).join("\n")});
    await sql`UPDATE workspace_alert_email_attempts SET delivered_at=now() WHERE distributor_id=${tenant.id} AND attempt=${attempt}`;
    return Response.json({state:"sent",notices:notices.length});
  }catch{
    return Response.json({state:"delivery-unconfirmed"},{status:502});
  }
}
