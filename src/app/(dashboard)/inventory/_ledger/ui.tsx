import { cloneElement, useId, type ReactElement, type ReactNode } from "react";
import Link from "@/components/ui/feature-link";
import { Button } from "@/components/ui/button";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import type { Movement } from "@/lib/inventory/ledger-types";

export const inputStyle = "h-10 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm text-foreground focus-visible:border-primary";
export const panelStyle = "space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5";

export function Header({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return <header className="flex flex-wrap items-center justify-between gap-3">
    <div><h1 className="text-2xl font-bold">{title}</h1>{description && <p className="mt-1 text-muted-foreground">{description}</p>}</div>
    {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
  </header>;
}
export function ActionLink({ href, children, primary = false }: { href: string; children: ReactNode; primary?: boolean }) {
  return <Button asChild variant={primary ? "default" : "outline"}><Link href={href}>{children}</Link></Button>;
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
export function LedgerTable({ title, columns, rows }: { title: string; columns: string[]; rows: ReactNode[][] }) {
  return <div role="region" aria-label={title} tabIndex={0} className={`${tableTheme.surface} ${tableTheme.scroll}`}>
    <table className="w-full whitespace-nowrap text-left text-sm">
      <thead className={tableTheme.header}><tr>{columns.map(name => <th scope="col" key={name} className={`px-4 py-3 ${name==="Actions"?"text-right":""}`}>{name}</th>)}</tr></thead>
      <tbody className="divide-y divide-border">{rows.map((cells, index) => <tr key={index} className={tableTheme.row}>{cells.map((cell, i) => <td key={i} className={`px-4 py-3 ${columns[i]==="Actions"?"text-right":""}`}>{cell}</td>)}</tr>)}
      {!rows.length && <tr><td colSpan={columns.length} className="px-4 py-8 text-center text-muted-foreground">No records yet.</td></tr>}</tbody>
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
