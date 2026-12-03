import "server-only";
import { developmentConnection } from "@/lib/db/development";
import { businessZone,type TimeRange } from "@/lib/business-period";

export const lifecycleEvents=["Archived","Deleted","Restored"] as const;
export function lifecycleEvent(value:string|null|undefined){
  return lifecycleEvents.some(event=>event===value)?value!:"all";
}
export async function readCustomerAudit(range:TimeRange,event:string,query:string,offset:number,limit:number){
  const {sql,distributor}=developmentConnection();
  const rows=await sql`SELECT a.customer_id,to_char(a.posted_at AT TIME ZONE ${businessZone},'YYYY-MM-DD HH24:MI:SS') AS posted,
    a.event,a.snapshot->>'name' AS customer,a.snapshot->>'kind' AS kind,a.snapshot->>'phone' AS phone
    FROM customer_lifecycle_audit a JOIN distributors d ON d.id=a.distributor_id
    WHERE d.code=${distributor} AND a.posted_at>=${range.from}::date::timestamp AT TIME ZONE ${businessZone}
    AND a.posted_at<(${range.to}::date+1)::timestamp AT TIME ZONE ${businessZone}
    AND (${event}='all' OR a.event=${event})
    AND (${query}='' OR strpos(lower(concat_ws(' ',a.snapshot->>'name',a.snapshot->>'phone')),lower(${query}))>0)
    ORDER BY a.posted_at DESC,a.id DESC LIMIT ${limit} OFFSET ${offset}` as
    {customer_id:string;posted:string;event:string;customer:string;kind:string;phone:string|null}[];
  return {rows,table:{columns:["Date (PKT)","Customer","Event","Type","Phone"],rows:rows.map(row=>[row.posted,row.customer,row.event,row.kind,row.phone])}};
}
