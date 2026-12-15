import { requireWorkspace } from "@/lib/auth/access";
import { notFound } from "next/navigation";
import { CalendarDays, CreditCard, FileText, Package, Store, Truck, UserRound } from "lucide-react";
import { readInventoryDocuments } from "@/lib/inventory/ledger";
import { readDelivery,readItemRefunds } from "@/lib/inventory/sales";
import { readDeliveryRoster, readSaleRiderAssignment } from "@/lib/inventory/delivery-directory";
import { DeliveryActions } from "../delivery/delivery-actions";
import { RiderAssignment } from "../delivery/rider-assignment";
import { featureState,routeFeatureState } from "@/lib/features/definitions";
import { ShipmentStatusForm } from "./shipment-status-form";
import { DispatchCard } from "./dispatch-card";
import { readSalePayments } from "@/lib/inventory/shop";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { requireInventoryProject } from "../inventory/_ledger/page-data";
import { ActionLink, Header, LedgerTable, panelStyle } from "../inventory/_ledger/ui";
import { PaymentForm } from "../inventory/_ledger/payment-form";
import { invoiceData } from "./invoice-data";
import { InvoiceContent } from "./invoice-content";
import { SaleStatus } from "./sale-status";
import { PrintPicker } from "./print-picker";
import { SaleActionsMenu } from "./sale-actions-menu";
import styles from "./receipt.module.css";

export async function SaleDetail({id,invoices,history=false}: {id:string;invoices:boolean;history?:boolean}) {
  const {seller}=await requireWorkspace();
  const project=await requireInventoryProject(id);
  const dispatchEnabled=!seller&&featureState("rider_dispatch",project.policies)==="available";
  const [sale]=await readInventoryDocuments("sale",id);
  if(!sale)notFound();
  const [payments,delivery,refunds]=await Promise.all([
    readSalePayments(id),dispatchEnabled?readDelivery(id):null,readItemRefunds({saleId:id}),
  ]);
  const data=await invoiceData(sale);
  const path=history?"/sales/history":invoices?"/sales/invoices":"/sales/all";
  const canEdit=!history&&!invoices&&!sale.archived_at&&!sale.reversal_reason&&sale.payment_status!=="Refunded";
  const deliveryAvailable=routeFeatureState("/delivery/orders",project.policies)==="available";
  const shipmentStatus=sale.shipment_status??"";
  const canManageDelivery=!history&&!sale.archived_at&&!sale.reversal_reason&&sale.payment_status!=="Refunded"
    &&deliveryAvailable&&["pending","dispatched","picked_up"].includes(shipmentStatus);
  const canAssign=canManageDelivery&&["pending","dispatched"].includes(shipmentStatus)
    &&routeFeatureState("/delivery/riders",project.policies)==="available";
  const [riders,assignment]=await Promise.all([
    canAssign?readDeliveryRoster():[],
    canAssign||(seller&&canManageDelivery)?readSaleRiderAssignment(id):undefined,
  ]);
  const open=canEdit&&Number(data.balance)>0;
  const hasLineTax=data.lines.some(line=>line.tax!==undefined);
  const canRevise=!seller&&open&&sale.payment_status!=="Partially refunded"&&["pending","collection","walk_in"].includes(sale.shipment_status??"");
  const money=(amount:string)=>formatCurrency(amount,sale.currency);
  return <main className="max-w-5xl space-y-5">
    <Header title={invoices?sale.reference:`Sale ${sale.reference}`}
      actions={<><ActionLink href={path}>Back to {history?"history":invoices?"invoices":"sales"}</ActionLink>
        <PrintPicker invoice={sale.reference} href={`${path}/${id}/receipt`}/>
        {!invoices&&!history&&<SaleActionsMenu id={id} invoice={sale.reference} paid={sale.paid} status={sale.payment_status} archived={!!sale.archived_at}/>}
      </>}/>
    {invoices ? <article className={styles.modern}><InvoiceContent data={data}/></article> :
    <section className={panelStyle}>
      <div className="flex flex-wrap items-center gap-2"><SaleStatus status={sale.payment_status}/>
        <span className="rounded-full border bg-muted px-2.5 py-1 text-xs">{sale.archived_at?"Archived":sale.reversal_reason?"Reversed":"Sale completed"}</span></div>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        {([{label:"Invoice",value:sale.reference,icon:FileText},{label:"Issued by",value:data.issuer||"—",icon:UserRound},{label:"Payment method",value:data.payment||"—",icon:CreditCard},
          {label:"Customer",value:data.customer,icon:UserRound},{label:"Units sold",value:sale.units,icon:Package},{label:"Units returned",value:sale.units_returned??"0",icon:Package},{label:"Net units",value:sale.net_units??sale.units,icon:Package},
          {label:"Date",value:formatDateTime(sale.posted_at),icon:CalendarDays},{label:"Warehouse",value:sale.warehouse,icon:Store}]).map(({label,value,icon:Icon})=>
            <div key={label} className="flex flex-wrap items-center gap-2"><Icon className="size-4 text-primary"/>
              <dt className="text-muted-foreground">{label}</dt><dd className="font-medium capitalize">{value}</dd>
            </div>)}
      </dl>
      {sale.walk_in_note&&<aside className="rounded-xl border bg-muted/35 p-3">
        <h2 className="text-sm font-semibold">Walk-in sale notes</h2><p className="mt-1 whitespace-pre-wrap break-words text-sm">{sale.walk_in_note}</p>
      </aside>}
      <div className="grid gap-2">
        <h2 className="font-semibold">Items Purchased</h2>
        <LedgerTable title="Purchased items" mobileCards columns={["Product","Quantity","Unit price","Discount",...(hasLineTax?["Tax"]:[]),"Net amount"]}
          rows={data.lines.map(line=>[
            <div key="item">{line.name}{line.lot&&<span className="block text-xs text-muted-foreground">Lot {line.lot}</span>}</div>,
            line.quantity,money(line.unitPrice),line.discount?money(line.discount):"—",
            ...(hasLineTax?[line.tax!==undefined?money(line.tax):"—"]:[]),money(line.amount)])}/>
      </div>
      <dl className="ml-auto grid max-w-md gap-2 rounded-xl border bg-muted/45 p-3 text-sm">
        {[[ "Subtotal", data.subtotal ], ...(Number(data.discount)>0?[["Discount","-"+data.discount]]:[]),
          [hasLineTax?"Tax by item":`Tax (${Number(data.taxRate)}%)`,data.tax],["Original total",data.total],
          ...(Number(sale.credited_total)>0?[["Credited",sale.credited_total!]]:[]),[Number(data.refunded)>0?"Payment retained":"Paid",data.paid],["Balance due",data.balance],
          ...(Number(data.refunded)>0?[["Refunded",data.refunded]]:[])].map(([label,value])=>
          <div key={label} className={`flex justify-between gap-3 ${label==="Original total"?"border-t pt-2 font-bold text-primary":""}`}><dt>{label}</dt><dd>{money(value)}</dd></div>)}
      </dl>
    </section>}
    {seller&&!history&&routeFeatureState("/delivery/orders",project.policies)==="available"&&["pending","dispatched","picked_up","delivered"].includes(sale.shipment_status??"")&&<ActionLink href={`/delivery/orders?q=${encodeURIComponent(sale.reference)}`}>Track delivery</ActionLink>}
    {(sale.shipment_status||(!history&&delivery?.hasCustomer))&&<section aria-label="Delivery and shipment" className="overflow-hidden rounded-xl border bg-card">
      {!seller&&canAssign&&<div className="grid gap-3 border-b border-border p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-center">
        <div className="flex items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Truck className="size-[18px]" aria-hidden/></span>
          <div><h2 className="text-sm font-semibold">Delivery assignment</h2>
            <p className="text-sm text-muted-foreground">{assignment?assignment.name:"Awaiting rider assignment"}</p></div>
        </div>
        <RiderAssignment key={assignment?.id??"unassigned"} sale={id} reference={sale.reference} current={assignment??null} riders={riders}/>
      </div>}
      {seller&&canManageDelivery&&<div className="space-y-2 border-b border-border p-4">
        <h2 className="text-sm font-semibold">Delivery</h2>
        <DeliveryActions key={`${shipmentStatus}:${assignment?.id??""}`} canAssign={canAssign} riders={riders}
          row={{id,reference:sale.reference,status:shipmentStatus,rider_id:assignment?.id??null,rider:assignment?.name??null}}/>
      </div>}
      {sale.shipment_status&&<ShipmentStatusForm key={sale.shipment_status} id={id} status={sale.shipment_status} editable={!seller&&canEdit}/>}
      <div className="[&>section]:rounded-none [&>section]:border-0 [&>section]:border-t">
        {!history&&delivery?.hasCustomer&&<DispatchCard id={id} location={delivery.location}
      canDispatch={!sale.archived_at&&!sale.reversal_reason&&sale.payment_status!=="Refunded"&&sale.shipment_status==="pending"}/>}
      </div>
    </section>}
    {(sale.replacement_id||sale.revised_from)&&<section className={panelStyle}><h2 className="font-semibold">Invoice history</h2>
      {sale.replacement_id&&<ActionLink href={`/sales/invoices/${sale.replacement_id}`}>View replacement invoice</ActionLink>}
      {sale.revised_from&&<ActionLink href={`/sales/invoices/${sale.revised_from}`}>View original invoice</ActionLink>}
    </section>}
    {refunds.length>0&&<section className={panelStyle}>
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Refund history</h2>
        <ActionLink href={`/sales/returns?sale=${id}`}>All credit notes</ActionLink></div>
      <LedgerTable title="Sale refunds" columns={["Credit note","Date","Units","Payout","Details"]} rows={refunds.slice(0,50).map(refund=>[
        refund.reference,formatDateTime(refund.posted_at),refund.units,money(refund.payout),
        <ActionLink key="credit" href={`/sales/returns/${refund.id}`}>View credit note</ActionLink>,
      ])}/>
    </section>}
    {sale.archived_at&&<p className="rounded-xl border bg-card p-4 text-sm"><strong>Archived {formatDateTime(sale.archived_at)}</strong>
      {sale.archive_reason&&` · ${sale.archive_reason}`}</p>}
    {sale.reversal_reason&&<p className="rounded-xl border bg-card p-4 text-sm"><strong>Reversal reason</strong> · {sale.reversal_reason}{sale.refund_method&&` · ${sale.refund_method}`}</p>}
    {(payments.length>0||Number(data.balance)>0)&&<section id="sale-payments" className={panelStyle}>
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">{open?"Manage open sale":"Payments"}</h2>
        {canRevise&&<ActionLink href={`/sales/all/${id}/revise`}>Revise items and totals</ActionLink>}</div>
      {payments.length>0&&<LedgerTable title="Recorded payments" columns={["Date","Method","Amount"]}
        rows={payments.map(payment=>[formatDateTime(payment.posted_at),<span key="method" className="capitalize">{payment.method}</span>,money(payment.amount)])}/>}
      {open&&<PaymentForm key={data.balance} saleId={sale.id} balance={data.balance}/>}
    </section>}
  </main>;
}
