import { notFound } from "next/navigation";
import { readAdjustmentCount, readInventoryDocuments, readMovements } from "@/lib/inventory/ledger";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { requireInventoryProject, pageOffset } from "./page-data";
import { ActionLink, Header, LedgerTable, MovementTable, movementLabels, panelStyle } from "./ui";
import RecordPreview from "./record-preview";
import { PrintInvoice } from "./print";
import { readSalePayments } from "@/lib/inventory/shop";
import { PaymentForm } from "./payment-form";
import { ReceiveTransfer } from "./forms";

function PaymentStatus({ status }: { status: string | null }) {
  const color = status === "Paid" ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" :
    status === "Partial" ? "bg-amber-500/10 text-amber-700 dark:text-amber-300" :
    "bg-red-500/10 text-red-700 dark:text-red-300";
  return <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${color}`}>{status || "—"}</span>;
}

export async function Documents({ kind, path, title, description, page, action }: {
  kind:string; path:string; title:string; description:string; page?:string; action?:string;
}) {
  await requireInventoryProject();
  const offset=pageOffset(page);
  const rows=await readInventoryDocuments(kind,undefined,offset);
  const hasGroup=rows.some(r=>r.group_code);
  return <main className="space-y-5"><Header title={title} description={description} actions={action && <ActionLink href={path+"/new"} primary>{action}</ActionLink>}/>
    {kind==="sale" ? <LedgerTable title={title} columns={["Invoice","Posted","Warehouse","Customer","Group","Units","Net","Tax","Total","Paid","Balance","Status","Details"]}
      rows={rows.slice(0,50).map(r=>{
        const money = (value:string|null)=>value===null ? "—":formatCurrency(Number(value),r.currency);
        return [r.reference || r.id.slice(0,8),formatDateTime(r.posted_at),r.warehouse,
          <div key="customer">{r.customer || "Walk-in"}{r.customer_kind==="pharmacy" && <span className="block text-xs text-muted-foreground">Pharmacy</span>}</div>,
          r.customer_group || "—",r.units,money(r.net),money(r.tax),money(r.total),money(r.paid),money(r.balance),
          <PaymentStatus key="status" status={r.payment_status}/>,<ActionLink key="detail" href={path+"/"+r.id}>View sale</ActionLink>];
      })}/> : <LedgerTable title={title} columns={["Posted","Reference",...(hasGroup?["Batch number"]:[]),"Warehouse","Status","Details"]}
      rows={rows.slice(0,50).map(r=>[formatDateTime(r.posted_at),r.reference || r.id.slice(0,8),...(hasGroup?[r.group_code??""]:[]),r.destination ? r.warehouse+" → "+r.destination : r.warehouse,
        r.kind==="dispatch" ? r.outstanding ? "In transit" : r.completion==="transfer_return" ? "Returned" : "Received" : "Posted",
        <RecordPreview key={r.id} label={r.reference || r.id.slice(0,8)} href={path+"/"+r.id} facts={[
          ["Movement",movementLabels[r.kind]],["Warehouse",r.warehouse],["Posted",formatDateTime(r.posted_at)],["Reason",r.reason || "—"],
        ]}/>])}/>}
    <Pagination path={path} offset={offset} more={rows.length>50}/>
  </main>;
}
export function Pagination({ path, offset, more }: { path:string; offset:number; more:boolean }) {
  return <div className="flex gap-2">{offset>0 && <ActionLink href={`${path}?page=${offset/50}`}>Previous</ActionLink>}
    {more && <ActionLink href={`${path}?page=${offset/50+2}`}>Next</ActionLink>}</div>;
}

export async function DocumentDetail({ id, path, kinds }: { id:string; path:string; kinds:string[] }) {
  await requireInventoryProject(id);
  const [doc]=await readInventoryDocuments(undefined,id);
  if(!doc || !kinds.includes(doc.kind)) notFound();
  const [movements,payments,count]=await Promise.all([allDocumentMovements(id),doc.kind==="sale"?readSalePayments(id):[],doc.kind==="adjustment"?readAdjustmentCount(id):undefined]);
  const hasLot=movements.some(r=>r.lot);
  const shipment=["dispatch","transfer_receipt","transfer_return"].includes(doc.kind);
  const shipmentMedicines=new Map<string,number>();
  if(shipment) for(const r of movements) shipmentMedicines.set(r.medicine,(shipmentMedicines.get(r.medicine)??0)+Math.abs(r.delta));
  const money=(value:string|null)=>value===null ?"—":formatCurrency(Number(value),doc.currency);
  return <main className="space-y-5">
    <div className={doc.kind === "sale" ? "space-y-5 print:hidden" : "space-y-5"}>
    <Header title={movementLabels[doc.kind]} description={doc.reference || doc.id} actions={<><div className="print:hidden"><ActionLink href={path}>Back to records</ActionLink></div>{doc.kind==="sale" && <div className="flex flex-wrap gap-2 print:hidden"><ActionLink href={path+"/"+doc.id+"/receipt"} primary>Invoice and receipt</ActionLink><PrintInvoice/></div>}</>}/>
    <section className={panelStyle}>
      <dl className="grid gap-3 text-sm sm:grid-cols-3">
        <div><dt className="text-muted-foreground">Warehouse</dt><dd>{doc.warehouse}</dd></div>
        {doc.group_code && <div><dt className="text-muted-foreground">Batch number</dt><dd>{doc.group_code}</dd></div>}
        {doc.destination && <div><dt className="text-muted-foreground">Destination</dt><dd>{doc.destination}</dd></div>}
        <div><dt className="text-muted-foreground">Posted at</dt><dd>{formatDateTime(doc.posted_at)}</dd></div>
        {(doc.kind==="sale" || doc.customer) && <div><dt className="text-muted-foreground">Customer</dt><dd>{doc.customer || "Walk-in customer"}{doc.customer_kind==="pharmacy" ? " · Pharmacy" : ""}</dd></div>}
        {doc.customer_group && <div><dt className="text-muted-foreground">Customer group</dt><dd>{doc.customer_group}</dd></div>}
        {doc.kind==="dispatch" && <div><dt className="text-muted-foreground">Shipment status</dt><dd>{doc.outstanding ? "In transit" : doc.completion==="transfer_return" ? "Returned" : "Received"}</dd></div>}
        {doc.supplier && <div><dt className="text-muted-foreground">Supplier</dt><dd>{doc.supplier}</dd></div>}
        {count && <>
          <div><dt className="text-muted-foreground">Recorded quantity</dt><dd>{count.recorded}</dd></div>
          <div><dt className="text-muted-foreground">Physically counted quantity</dt><dd>{count.counted}</dd></div>
          <div><dt className="mb-1 text-muted-foreground">Source receipt</dt>
            <dd><ActionLink href={`/purchases/goods-received/${count.receipt_id}`}>{count.reference || count.receipt_id.slice(0,8)}</ActionLink></dd></div>
        </>}
        {doc.reason && <div><dt className="text-muted-foreground">Reason</dt><dd>{doc.reason}</dd></div>}
        {doc.kind==="sale" && <>
          <div><dt className="text-muted-foreground">Net revenue</dt><dd>{money(doc.net)}</dd></div>
          <div><dt className="text-muted-foreground">Cost of goods sold</dt><dd>{money(doc.cost)}</dd></div>
          <div><dt className="text-muted-foreground">Gross profit</dt><dd>{money(doc.profit)}</dd></div>
          <div><dt className="text-muted-foreground">Total</dt><dd>{money(doc.total)}</dd></div>
          <div><dt className="text-muted-foreground">Paid</dt><dd>{money(doc.paid)}</dd></div>
          <div><dt className="text-muted-foreground">Balance due</dt><dd>{money(doc.balance)}</dd></div>
          <div><dt className="mb-1 text-muted-foreground">Payment status</dt><dd><PaymentStatus status={doc.payment_status}/></dd></div>
        </>}
      </dl>
      {doc.completion && <p className="text-sm">{movementLabels[doc.completion]}</p>}
      {doc.outstanding && <ReceiveTransfer id={doc.id}/>}
    </section>
    {doc.kind==="sale" && (payments.length>0 || Number(doc.balance)>0) && <section className={panelStyle}>
      <h2 className="text-base font-semibold">Payments</h2>
      {payments.length>0 && <LedgerTable title="Recorded payments" columns={["Received","Method","Amount"]}
        rows={payments.map(payment=>[formatDateTime(payment.posted_at),<span key={payment.id} className="capitalize">{payment.method}</span>,money(payment.amount)])}/>}
      {doc.balance && Number(doc.balance)>0 && <PaymentForm saleId={doc.id} balance={doc.balance}/>}
    </section>}
    {shipment ? <LedgerTable title="Shipment medicines" columns={["Medicine","Individual units"]} rows={[...shipmentMedicines]}/> : <MovementTable rows={movements}/>}
    </div>
    {doc.kind === "sale" && <section className="hidden space-y-4 print:block print:text-black">
      <h1 className="text-2xl font-bold">PharmaDev Sales Invoice</h1>
      <p>{doc.id} · {formatDateTime(doc.posted_at)}</p>
      <p>{doc.warehouse}{doc.customer ? " · "+doc.customer : ""}</p>
      <LedgerTable title="Invoice lines" columns={["Medicine", ...(hasLot?["Manufacturer lot"]:[]), "Quantity", "Unit price", "After discounts"]}
        rows={movements.map(r=>[r.medicine,...(hasLot?[r.lot]:[]),-r.delta,money(r.unit_price),money(r.revenue)])}/>
      <p>Net subtotal {money(doc.net)} · Tax {money(doc.tax)} · Total {money(doc.total)}</p>
      <p>Paid {money(doc.paid)} · Balance due {money(doc.balance)} · {doc.payment_status}</p>
    </section>}
  </main>;
}

export async function allDocumentMovements(id: string) {
  const rows = [];
  for (let offset = 0; ; offset += 50) {
    const page = await readMovements({document:id},offset);
    rows.push(...page.slice(0,50));
    if(page.length<=50) return rows;
  }
}
