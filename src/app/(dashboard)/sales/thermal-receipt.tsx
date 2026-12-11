import { requireWorkspace } from "@/lib/auth/access";
import { notFound } from "next/navigation";
import { featureState } from "@/lib/features/definitions";
import { readDelivery } from "@/lib/inventory/sales";
import { DispatchCard } from "./dispatch-card";
import { readInventoryDocuments } from "@/lib/inventory/ledger";
import { requireInventoryProject } from "../inventory/_ledger/page-data";
import { ActionLink, Header } from "../inventory/_ledger/ui";
import { ReceiptControls } from "./receipt-controls";
import { InvoiceContent } from "./invoice-content";
import { invoiceData } from "./invoice-data";

export async function ThermalReceipt({id,path,format}: {id:string;path:string;format?:string}) {
  const {seller}=await requireWorkspace();
  const project=await requireInventoryProject(id);
  const enabled=!seller&&path!=="/sales/history"&&featureState("rider_dispatch",project.policies)==="available";
  const [[sale],delivery]=await Promise.all([readInventoryDocuments("sale",id),enabled?readDelivery(id):null]);
  if(!sale)notFound();
  const data=await invoiceData(sale);
  return <main className="space-y-5 print:space-y-0">
    <div className="print:hidden"><Header title="Invoice and receipt" description={sale.reference} actions={<ActionLink href={`${path}/${id}`}>Back to details</ActionLink>}/></div>
    {delivery?.hasCustomer&&<div className="max-w-xl print:hidden"><DispatchCard id={id} location={delivery.location}
      canDispatch={!sale.archived_at&&!sale.reversal_reason&&sale.payment_status!=="Refunded"&&sale.shipment_status==="pending"}/></div>}
    <ReceiptControls key={format} initialFormat={format==="thermal"?"thermal":"modern"} data={data} thermalChildren={<InvoiceContent data={data} legacy/>}>
      <InvoiceContent data={data}/>
    </ReceiptControls>
  </main>;
}
