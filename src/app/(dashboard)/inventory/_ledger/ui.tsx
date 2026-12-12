import { cloneElement, useId, type ReactElement, type ReactNode } from "react";
import Link from "@/components/ui/feature-link";
import { Button } from "@/components/ui/button";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import type { Movement } from "@/lib/inventory/ledger-types";

export const inputStyle = "h-10 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm text-foreground focus-visible:border-primary";
export const panelStyle = "space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5";

export function Header({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return <header className="flex flex-wrap items-center justify-between gap-3">
    <div className="min-w-0"><h1 className="text-2xl font-bold [overflow-wrap:anywhere]">{title}</h1>{description && <p className="mt-1 text-muted-foreground">{description}</p>}</div>
    {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
  </header>;
}
export function ActionLink({ href, children, primary = false, className }: { href: string; children: ReactNode; primary?: boolean; className?:string }) {
  return <Button asChild variant={primary ? "default" : "outline"} className={className}><Link href={href}>{children}</Link></Button>;
}
export function Field({ label, hint, children }: { label: string; hint?:string; children: ReactElement<{ id?: string; "aria-describedby"?:string }> }) {
  const id = useId();
  return <div className="grid min-w-0 content-start gap-2 text-sm font-medium">
    <label htmlFor={id}>{label}</label>{cloneElement(children,{id,...(hint?{"aria-describedby":id+"-hint"}:{})})}
    {hint&&<span id={id+"-hint"} className="text-xs font-normal text-muted-foreground">{hint}</span>}
  </div>;
}
export const tableTheme = {
  surface:"min-w-0 rounded-xl border border-border bg-card",
  scroll:"overflow-x-auto rounded-t-xl",
  header:"border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground",
  row:"transition-colors hover:bg-muted/30",
  trigger:"size-9 rounded-lg border border-border bg-background p-0 text-foreground hover:bg-muted hover:text-primary dark:text-foreground data-[state=open]:bg-muted",
};
export function LedgerTable({ title, columns, rows, mobileCards = false }: {
  title: string; columns: string[]; rows: ReactNode[][]; mobileCards?: boolean;
}) {
  return <div role="region" aria-label={title} tabIndex={0} className={`${tableTheme.surface} ${tableTheme.scroll}`}>
    <table role="table" aria-label={title} className={`w-full text-left text-sm ${mobileCards?"block sm:table":"whitespace-nowrap"}`}>
      <thead role="rowgroup" className={`${tableTheme.header} ${mobileCards?"sr-only sm:not-sr-only":""}`}>
        <tr role="row">{columns.map(name => <th role="columnheader" scope="col" key={name} className={`px-4 py-3 ${name==="Actions"?"text-right":""}`}>{name}</th>)}</tr>
      </thead>
      <tbody role="rowgroup" className={`divide-y divide-border ${mobileCards?"block sm:table-row-group":""}`}>
        {rows.map((cells, index) => <tr role="row" key={index} className={`${tableTheme.row} ${mobileCards?"block py-2 sm:table-row":""}`}>
          {cells.map((cell, i) => <td role="cell" key={i} className={`px-4 ${mobileCards?"grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-baseline gap-3 py-1.5 sm:table-cell sm:py-3":"py-3"} ${columns[i]==="Actions"?"text-right":""}`}>
            {mobileCards
              ? <><span aria-hidden className="text-xs font-medium text-muted-foreground sm:hidden">{columns[i]}</span><div className="min-w-0 [overflow-wrap:anywhere]">{cell}</div></>
              : cell}
          </td>)}
        </tr>)}
        {!rows.length && <tr role="row" className={mobileCards?"block sm:table-row":undefined}>
          <td role="cell" colSpan={columns.length} className={`px-4 py-8 text-center text-muted-foreground ${mobileCards?"block sm:table-cell":""}`}>No records yet.</td>
        </tr>}
      </tbody>
    </table>
  </div>;
}
export const movementLabels: Record<string, string> = { purchase_return:"Purchase return",expiry_assignment:"Expiry reassignment",lot_movement:"Whole-lot movement", receipt: "Receipt", adjustment: "Adjustment", dispatch: "Transfer dispatch", transfer_receipt: "Transfer received", transfer_return: "Transfer returned", sale: "Sale", stock_count: "Stock count", sale_reversal: "Sale reversal" };
export function MovementTable({ rows }: { rows: Movement[] }) {
  const hasLot=rows.some(r=>r.lot);
  const hasGroup=rows.some(r=>r.group_code);
  return <LedgerTable title="Stock activity" columns={["Posted", "Movement", "Medicine", ...(hasGroup?["Batch number"]:[]), ...(hasLot?["Manufacturer lot"]:[]), "Warehouse", "Quantity", "Unit cost", "Unit price", "Net revenue", "Reference"]}
    rows={rows.map(r => [formatDateTime(r.posted_at), movementLabels[r.kind], r.medicine, ...(hasGroup?[r.group_code??""]:[]), ...(hasLot?[r.lot]:[]),
      r.warehouse, r.delta > 0 ? `+${r.delta}` : r.delta,
      r.unit_cost===null?"—":formatCurrency(Number(r.unit_cost),r.currency), r.unit_price === null ? "—" : formatCurrency(Number(r.unit_price),r.currency),
      r.revenue === null ? "—" : formatCurrency(Number(r.revenue),r.currency), r.reference || r.document_id.slice(0,8)])} />;
}
