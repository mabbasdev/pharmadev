import { notFound } from "next/navigation";
import { readInventoryDocuments } from "@/lib/inventory/ledger";
import { requireInventoryProject } from "../inventory/_ledger/page-data";
import { ActionLink, Header } from "../inventory/_ledger/ui";
import { ReceiptControls } from "./receipt-controls";
import { InvoiceContent } from "./invoice-content";
import { invoiceData } from "./invoice-data";

export async function ThermalReceipt({id,path,format}: {id:string;path:string;format?:string}) {
  await requireInventoryProject(id);
  const [sale]=await readInventoryDocuments("sale",id);
  if(!sale)notFound();
  const data=await invoiceData(sale);
  return <main className="space-y-5 print:space-y-0">
    <div className="print:hidden"><Header title="Invoice and receipt" description={sale.reference} actions={<ActionLink href={`${path}/${id}`}>Back to details</ActionLink>}/></div>
    <ReceiptControls key={format} initialFormat={format==="thermal"?"thermal":"modern"} data={data}>
      <InvoiceContent data={data}/>
    </ReceiptControls>
  </main>;
}
