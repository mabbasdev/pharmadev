import { readFeatureSettings } from "@/lib/features/settings";
import { routeFeatureState } from "@/lib/features/definitions";
import { developmentConnection,workspaceConfigured } from "@/lib/db/development";
import { readWorkspaceNotifications } from "@/lib/inventory/notifications";
import { z } from "zod";

const headers={"Cache-Control":"private, no-store"};

export async function GET() {
  if(!workspaceConfigured())return new Response(null,{status:404});
  const {policies}=await readFeatureSettings();
  if(routeFeatureState("/notifications",policies)!=="available")return new Response(null,{status:404});
  return Response.json(await readWorkspaceNotifications(policies),{headers});
}

export async function POST(request:Request) {
  if(!workspaceConfigured())return new Response(null,{status:404});
  // Only same-origin JSON clients may mark workspace notifications as read.
  const fetchSite=request.headers.get("sec-fetch-site");
  if(fetchSite?fetchSite!=="same-origin":request.headers.get("origin")!==new URL(request.url).origin)
    return new Response(null,{status:403});
  const {policies}=await readFeatureSettings();
  if(routeFeatureState("/notifications",policies)!=="available")return new Response(null,{status:404});
  const parsed=z.object({id:z.string().max(180).optional()}).safeParse(await request.json().catch(()=>null));
  if(!parsed.success)return new Response(null,{status:400});
  const visible=await readWorkspaceNotifications(policies);
  const ids=visible.filter(item=>!item.read&&(!parsed.data.id||item.id===parsed.data.id)).map(item=>item.id);
  if(ids.length){
    const {sql,distributor}=developmentConnection();
    await sql`INSERT INTO workspace_notification_reads(distributor_id,alert_key)
      SELECT d.id,alert FROM distributors d CROSS JOIN unnest(${ids}::text[]) alert WHERE d.code=${distributor}
      ON CONFLICT DO NOTHING`;
  }
  return Response.json({updated:ids},{headers});
}
