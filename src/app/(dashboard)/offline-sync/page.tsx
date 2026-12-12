import { requireStaff } from "@/lib/auth/access";
import { developmentConnection } from "@/lib/db/development";
import { localPostgresEnabled } from "@/lib/db/local-postgres";
import { formatCurrency,formatDateTime } from "@/lib/utils";
import { Header,LedgerTable,panelStyle } from "../inventory/_ledger/ui";

export default async function OfflineSyncPage(){
  await requireStaff();
  const {sql,distributor}=developmentConnection();
  const rows=await sql`SELECT q.sale_id,q.currency,q.payload->>'quotedTotal' AS total,q.payload->>'paidAmount' AS received,
    q.recorded_at::text,q.state,q.detail FROM pharmadev_offline_checkout q JOIN distributors d ON d.id=q.distributor_id
    WHERE d.code=${distributor} ORDER BY q.recorded_at DESC LIMIT 100`;
  const local=localPostgresEnabled();
  return <main className="space-y-5">
    <Header title="Offline checkout sync" description={local?"Workstation checkout queue":"Hosted checkout import and review"}/>
    <section className={panelStyle}><p className="text-sm text-muted-foreground">
      {local?"A queued transaction and its receipt are saved on this PC.":"Review entries preserve the offline checkout. Inventory and payment posting complete when the checkout can be accepted."}
    </p></section>
    <LedgerTable title="Latest offline checkouts" columns={["Invoice","Recorded","Total","Cash tendered","Status","Details"]} rows={rows.map(row=>[
      `OFF-${String(row.sale_id).toUpperCase()}`,formatDateTime(row.recorded_at),formatCurrency(row.total??"0",row.currency),formatCurrency(row.received??"0",row.currency),
      row.state==="posted"?"Posted":row.state==="review"?"Needs review":"Queued",row.detail??"—",
    ])}/>
  </main>;
}
