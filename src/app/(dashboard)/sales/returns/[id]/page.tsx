import { notFound } from "next/navigation";
import { readItemRefunds,readRefundLines } from "@/lib/inventory/sales";
import { readInventoryDocuments } from "@/lib/inventory/ledger";
import { formatCurrency } from "@/lib/utils";
import { requireInventoryProject } from "../../../inventory/_ledger/page-data";
import { ActionLink,Header } from "../../../inventory/_ledger/ui";
import { invoiceData } from "../../invoice-data";
import { InvoiceContent } from "../../invoice-content";
import { ReceiptControls } from "../../receipt-controls";

export default async function Page({params}:{params:Promise<{id:string}>}) {
  const {id}=await params;
  await requireInventoryProject(id);
  const [[refund],lines]=await Promise.all([readItemRefunds({refundId:id}),readRefundLines(id)]);
  if(!refund)notFound();
  const [sale]=await readInventoryDocuments("sale",refund.sale_id);
  if(!sale)notFound();
  const original=await invoiceData(sale);
  const total=Number(refund.net)+Number(refund.tax);
  const data={...original,documentLabel:"Credit note",originalReference:sale.reference,documentNote:refund.reason,appliedCredit:(total-Number(refund.payout)).toFixed(4),reference:refund.reference,date:refund.posted_at,
    status:"Credit issued",payment:refund.method,paid:"0",balance:"0",change:"0",refunded:refund.payout,
    subtotal:refund.net,discount:"0",net:refund.net,tax:refund.tax,total:total.toFixed(4),
    lines:lines.map(line=>({name:line.name,lot:line.lot??"",quantity:line.quantity,unitPrice:line.unit_price,amount:line.net}))};
  return <main className="space-y-5 print:space-y-0">
    <div className="space-y-2 print:hidden">
      <Header title={`Credit note ${refund.reference}`} description={refund.reason} actions={<>
        <ActionLink href="/sales/returns">Sales Returns</ActionLink><ActionLink href={`/sales/all/${refund.sale_id}`}>Original sale</ActionLink></>}/>
      <p className="text-sm text-muted-foreground">Payout {formatCurrency(refund.payout,refund.currency)} · Applied to outstanding balance {formatCurrency((total-Number(refund.payout)).toFixed(4),refund.currency)}</p>
    </div>
    <ReceiptControls data={data} initialFormat="modern"><InvoiceContent data={data}/></ReceiptControls>
  </main>;
}
