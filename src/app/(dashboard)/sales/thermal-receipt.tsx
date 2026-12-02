import { notFound } from "next/navigation";
import { readInventoryDocuments } from "@/lib/inventory/ledger";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { requireInventoryProject } from "../inventory/_ledger/page-data";
import { ActionLink, Header } from "../inventory/_ledger/ui";
import { allDocumentMovements } from "../inventory/_ledger/documents";
import { ReceiptControls } from "./receipt-controls";

export async function ThermalReceipt({ id, path }: { id: string; path: string }) {
  await requireInventoryProject(id);
  const [sale] = await readInventoryDocuments("sale", id);
  if (!sale) notFound();
  const lines = await allDocumentMovements(id);
  const money = (value: string | null) => value === null ? "—" : formatCurrency(Number(value), sale.currency);
  const totals = [["Net subtotal", sale.net], ["Tax", sale.tax], ["Total", sale.total], ["Paid", sale.paid], ["Balance due", sale.balance]];
  return <main className="space-y-5 print:space-y-0">
    <div className="print:hidden"><Header title="Invoice and receipt" actions={<ActionLink href={`${path}/${id}`}>Back to sale</ActionLink>} /></div>
    <ReceiptControls>
      <header className="mb-3 border-b border-dashed border-black pb-2 text-center">
        <h1 className="text-base font-bold">PharmaDev</h1>
        <p>Sales receipt</p>
        <p className="mt-1">{sale.reference || sale.id}</p>
        <p>{formatDateTime(sale.posted_at)} · {sale.warehouse}</p>
        <p>{sale.customer || "Walk-in customer"}{sale.customer_group ? ` · ${sale.customer_group}` : ""}</p>
      </header>
      <ul className="space-y-2 border-b border-dashed border-black pb-2">
        {lines.map((line, index) => <li key={index}>
          <p className="font-semibold">{line.medicine}</p>
          <div className="flex justify-between gap-2">
            <span>{Math.abs(line.delta)} × {money(line.unit_price)}</span><span>{money(line.revenue)}</span>
          </div>
        </li>)}
      </ul>
      <dl className="mt-2 space-y-1">
        {totals.map(([label, value]) => <div key={label} className="flex justify-between gap-2"><dt>{label}</dt><dd>{money(value)}</dd></div>)}
        {Number(sale.change) > 0 && <div className="flex justify-between gap-2"><dt>Cash change</dt><dd>{money(sale.change)}</dd></div>}
        <div className="flex justify-between gap-2 font-bold"><dt>Payment status</dt><dd>{sale.payment_status}</dd></div>
      </dl>
    </ReceiptControls>
  </main>;
}
