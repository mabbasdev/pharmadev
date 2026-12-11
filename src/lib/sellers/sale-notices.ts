import "server-only";

import { createHash,randomUUID } from "node:crypto";
import nodemailer from "nodemailer";
import { developmentConnection } from "@/lib/db/development";
import { alertMailSettings } from "@/lib/inventory/alert-mail";
import { formatCurrency } from "@/lib/utils";

export async function sendPendingSaleNotices(focusId?:string){
  const mail=alertMailSettings();
  if(!mail?.sender)return;

  const {sql,distributor}=developmentConnection();
  const attempt=randomUUID();
  const rows=await sql`
    WITH queue AS (
      SELECT pending.sale_id,pending.recipient_id
      FROM pharmadev_sale_notices pending
      JOIN inventory_documents i ON i.id=pending.sale_id JOIN distributors d ON d.id=i.distributor_id
      JOIN pharmadev_access_account a ON a.user_id=pending.recipient_id
      LEFT JOIN pharmadev_sellers s ON s.user_id=a.user_id
      WHERE d.code=${distributor} AND a.role='staff' AND a.revoked_at IS NULL AND s.archived_at IS NULL
        AND pending.emailed_at IS NULL AND pending.next_attempt_at<=now()
        AND EXISTS(SELECT FROM pharmadev_client_access WHERE singleton AND NOT suspended)
      ORDER BY (pending.sale_id=${focusId??null}::uuid) DESC NULLS LAST,pending.next_attempt_at
      LIMIT 5 FOR UPDATE OF pending SKIP LOCKED
    ), claimed AS (
      UPDATE pharmadev_sale_notices n SET next_attempt_at=now()+interval '5 minutes',attempt_id=${attempt}
      FROM queue q WHERE (n.sale_id,n.recipient_id)=(q.sale_id,q.recipient_id)
      RETURNING n.sale_id,n.recipient_id
    )
    SELECT q.sale_id,q.recipient_id,u.email,n.invoice_number,i.currency,i.result->>'total' AS total,
      coalesce(i.operator_name,n.sales_snapshot->>'issuer','PharmaDev') AS issuer
    FROM claimed q JOIN pharmadev_auth_user u ON u.id=q.recipient_id
    JOIN inventory_documents i ON i.id=q.sale_id JOIN sale_invoice_numbers n ON n.sale_id=q.sale_id`;
  if(!rows.length)return;

  const transport=typeof mail.options==="string"?nodemailer.createTransport(mail.options):nodemailer.createTransport(mail.options);
  let origin:URL|undefined;
  try{
    const url=new URL(process.env.APP_PUBLIC_URL??"");
    if(["https:","http:"].includes(url.protocol)&&!url.username&&!url.password)origin=url;
  }catch{/* The email still includes the references. */}

  await Promise.allSettled(rows.map(async row=>{
    const messageKey=createHash("sha256").update(`${row.sale_id}:${row.recipient_id}`).digest("hex");
    await transport.sendMail({
      from:mail.sender,to:row.email,messageId:`<${messageKey}@sales.pharmadev.invalid>`,
      subject:`New sale · ${row.invoice_number}`,
      text:[
        `Good news! ${row.issuer} posted a sale for ${formatCurrency(row.total??"0",row.currency)}.`,
        `Invoice: ${row.invoice_number}`,`Sale ID: ${row.sale_id}`,
        origin?new URL(`/sales/all/${row.sale_id}`,origin).href:"","PharmaDev",
      ].filter(Boolean).join("\n\n"),
    });
    await sql`UPDATE pharmadev_sale_notices SET emailed_at=now() WHERE sale_id=${row.sale_id}
      AND recipient_id=${row.recipient_id} AND attempt_id=${attempt}`;
  }));
}
