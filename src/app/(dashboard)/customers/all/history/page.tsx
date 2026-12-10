import { developmentConnection } from "@/lib/db/development";
import { formatDateTime } from "@/lib/utils";
import { requireInventoryProject, pageOffset } from "../../../inventory/_ledger/page-data";
import { ActionLink, Header, LedgerTable } from "../../../inventory/_ledger/ui";
import { Pagination } from "../../../inventory/_ledger/documents";

const tracked = {name:"Name",phone:"Phone",kind:"Customer type",group_id:"Group ID",notes:"Notes",license_number:"License #",license_expires_on:"License expiry",contact_email:"Contact email",contact_name:"Contact person",archived_at:"Archived",deleted_at:"Deleted",delivery_address:"Address",delivery_lat:"Latitude",delivery_lng:"Longitude"};

export default async function Page({searchParams}:{searchParams:Promise<{page?:string}>}) {
  await requireInventoryProject();
  const offset=pageOffset((await searchParams).page);
  const {sql,distributor}=developmentConnection();
  const rows=await sql`SELECT h.recorded_at::text,h.previous::text,h.current::text FROM pos_customer_history h
    JOIN distributors d ON d.id=h.distributor_id WHERE d.code=${distributor} ORDER BY h.id DESC LIMIT 51 OFFSET ${offset}`;
  return <main className="space-y-5">
    <Header title="Customer History" description="Changes to individual and pharmacy profiles." actions={<><ActionLink href="/customers/all">Customers</ActionLink><ActionLink href="/customers/all/history/lifecycle">Archive and deletion audit</ActionLink></>}/>
    <LedgerTable title="Customer changes" columns={["Date","Customer","Change"]} rows={rows.slice(0,50).map(row=>{
      const previous=row.previous?JSON.parse(row.previous):null,current=JSON.parse(row.current);
      return [formatDateTime(row.recorded_at),current.name,previous?
        <ul key="changes" className="space-y-1 whitespace-normal">{Object.entries(tracked).filter(([key])=>previous[key]!==current[key]).map(([key,label])=>
          <li key={key}><strong>{label}</strong> · {previous[key]||"—"} → {current[key]||"—"}</li>)}</ul>:"Profile recorded"];
    })}/>
    <Pagination path="/customers/all/history" offset={offset} more={rows.length>50}/>
  </main>;
}
