import { randomUUID,timingSafeEqual } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import nodemailer from "nodemailer";
import { localDay } from "@/lib/business-period";
import { readExpiryNotices,readExpirySettings } from "@/lib/inventory/notifications";

export const runtime="nodejs";
export async function POST(request:Request) {
  const secret=process.env.EXPIRY_CRON_SECRET;
  const supplied=Buffer.from(request.headers.get("authorization")??"");
  const expected=Buffer.from(`Bearer ${secret??""}`);
  if(!secret||secret.length<24||supplied.length!==expected.length||!timingSafeEqual(supplied,expected))
    return new Response(null,{status:401});
  const url=process.env.DATABASE_URL,smtp=process.env.SMTP_URL,sender=process.env.EXPIRY_EMAIL_FROM;
  if(!url||!smtp||!sender)return Response.json({state:"missing-email-configuration"},{status:503});
  const sql=neon(url),distributor="primary-distributor",connection={sql,distributor};
  const settings=await readExpirySettings(connection);
  const [tenant]=await sql`SELECT d.id FROM distributors d WHERE d.code=${distributor} AND NOT EXISTS(
    SELECT 1 FROM distributor_feature_flags f WHERE f.distributor_id=d.id
    AND f.feature_key IN('route_notifications','expiry_email_alerts','route_inventory','route_inventory_expiry')
    AND (f.hidden OR NOT f.enabled))`;
  if(!tenant||!settings.enabled||!settings.recipient)return Response.json({state:"disabled"});
  const notices=await readExpiryNotices(settings.lead_days,connection);
  if(!notices.length)return Response.json({state:"no-alerts"});
  const date=localDay(),attempt=randomUUID();
  const [claimed]=await sql`INSERT INTO expiry_email_attempts(distributor_id,business_day,attempt)
    VALUES(${tenant.id},${date},${attempt})
    ON CONFLICT(distributor_id,business_day) DO NOTHING RETURNING attempt`;
  if(!claimed)return Response.json({state:"already-attempted"});
  try{
    const server=new URL(smtp);
    if(!["smtp:","smtps:"].includes(server.protocol))throw new Error("Invalid SMTP URL");
    for(const [key,value] of [["connectionTimeout","15000"],["greetingTimeout","15000"],["socketTimeout","20000"]]){
      if(!server.searchParams.has(key))server.searchParams.set(key,value);
    }
    const transport=nodemailer.createTransport(server.toString());
    await transport.sendMail({from:sender,to:settings.recipient,subject:`PharmaDev expiry digest · ${date}`,
      text:notices.map(notice=>`${notice.title} — ${notice.message}`).join("\n")});
    await sql`UPDATE expiry_email_attempts SET delivered_at=now() WHERE distributor_id=${tenant.id} AND business_day=${date} AND attempt=${attempt}`;
    return Response.json({state:"sent",notices:notices.length});
  }catch{
    return Response.json({state:"delivery-unconfirmed"},{status:502});
  }
}
