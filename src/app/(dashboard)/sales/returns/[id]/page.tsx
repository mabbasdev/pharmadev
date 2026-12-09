import { creditDocumentData } from "../../credit-document-data";
import { notFound } from "next/navigation";
import { formatCurrency } from "@/lib/utils";
import { requireInventoryProject } from "../../../inventory/_ledger/page-data";
import { ActionLink,Header } from "../../../inventory/_ledger/ui";
import { InvoiceContent } from "../../invoice-content";
import { ReceiptControls } from "../../receipt-controls";

export default async function Page({params}:{params:Promise<{id:string}>}) {
  const {id}=await params;
  await requireInventoryProject(id);
  const result=await creditDocumentData(id);
  if(!result)notFound();
  const {refund,data,total}=result;
  return <main className="space-y-5 print:space-y-0">
    <div className="space-y-2 print:hidden">
      <Header title={`Credit note ${refund.reference}`} description={refund.reason} actions={<>
        <ActionLink href="/sales/returns">Sales Returns</ActionLink><ActionLink href={`/sales/all/${refund.sale_id}`}>Original sale</ActionLink></>}/>
      <p className="text-sm text-muted-foreground">Payout {formatCurrency(refund.payout,refund.currency)} · Applied to outstanding balance {formatCurrency((total-Number(refund.payout)).toFixed(4),refund.currency)}</p>
    </div>
    <ReceiptControls data={data} initialFormat="modern" thermalChildren={<InvoiceContent data={data} legacy/>}><InvoiceContent data={data}/></ReceiptControls>
  </main>;
}
