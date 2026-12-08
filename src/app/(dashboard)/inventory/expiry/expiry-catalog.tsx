"use client";

import { useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarPlus, ChevronLeft, ChevronRight, Columns3, Eye, MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import Link from "@/components/ui/feature-link";
import { SearchInput } from "@/components/ui/search-input";
import { expiryLevels, formatExpiryCutoff, type lotExpiryStatus } from "@/lib/inventory/expiry";
import type { Batch } from "@/lib/inventory/ledger-types";
import { cn } from "@/lib/utils";
import { tableTheme } from "../_ledger/ui";
import { CatalogSelect, popupItem, popupSurface } from "../medicines/catalog-fields";
import motion from "../medicines/catalog-motion.module.css";

const columns = [
  ["lot", "Lot"], ["expiry", "Expiry"], ["status", "Status"], ["physical", "On hand"],
  ["saleable", "Saleable"], ["inTransit", "In transit"],
] as const;
const pageSize = 20;
const menuClass = cn(motion.popup, popupSurface, "min-w-52");
const rowAction = cn(popupItem, "cursor-pointer gap-3 px-3 [&_svg]:size-4 [&_svg]:shrink-0");

type ExpiryLot = Pick<Batch, "id" | "medicine" | "sku" | "lot_number" | "expiry_cutoff" | "physical" | "saleable" | "in_transit"> & {
  expiry: ReturnType<typeof lotExpiryStatus>;
};

export function ExpiryCatalog({ lots, warehouses, warehouse }: {
  lots: ExpiryLot[];
  warehouses: { value: string; label: string }[];
  warehouse: string;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [page, setPage] = useState(1);
  const [hidden, setHidden] = useState<string[]>([]);
  const [updatingWarehouse, updateWarehouse] = useTransition();
  const q = (params.get("q") ?? "").slice(0, 160);
  const requestedStatus = params.get("status") ?? "";
  const status = Object.hasOwn(expiryLevels, requestedStatus) ? requestedStatus : "all";
  const search = q.trim().toLowerCase();
  const matching = lots.filter(lot => [lot.medicine, lot.sku, lot.lot_number].some(value => value.toLowerCase().includes(search)));
  const filtered = matching.filter(lot => status === "all" || lot.expiry.level === status);
  const visibleColumns = columns.filter(([key]) => !hidden.includes(key));
  const lastPage = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, lastPage);

  function setFilter(name: "q" | "warehouse" | "status", value: string) {
    const next = new URLSearchParams(window.location.search);
    if (!value || (name !== "q" && value === "all")) next.delete(name);
    else next.set(name, value);
    const url = next.size ? `?${next}` : window.location.pathname;
    setPage(1);
    if (name === "warehouse") updateWarehouse(() => router.replace(url, { scroll: false }));
    else window.history.replaceState(null, "", url);
  }

  return <>
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {Object.entries(expiryLevels).map(([key, level]) => <section key={key} className="rounded-xl border bg-card p-4">
        <p className={`inline-block rounded-full px-2 py-1 text-xs font-semibold ${level.tone}`}>{level.label}</p>
        <p className="mt-2 text-xl font-bold">{matching.filter(lot => lot.expiry.level === key).length}</p>
      </section>)}
    </div>
    <div className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:flex sm:flex-wrap">
      <SearchInput aria-label="Search expiry lots" className="sm:flex-1 sm:basis-56" placeholder="Search by medicine, SKU, or lot" value={q} maxLength={160}
        onChange={event => setFilter("q", event.target.value)} />
      <div className="grid gap-2 min-[570px]:grid-cols-2 sm:flex sm:flex-wrap">
        <div className="min-w-0 sm:w-44">
          <CatalogSelect label="Filter by warehouse" value={warehouse} disabled={updatingWarehouse}
            onChange={value => setFilter("warehouse", value)} items={[{ value: "all", label: "All warehouses" }, ...warehouses]} />
        </div>
        <div className="min-w-0 sm:w-48">
          <CatalogSelect label="Filter by expiry status" value={status} onChange={value => setFilter("status", value)}
            items={[{ value: "all", label: "All expiry statuses" }, ...Object.entries(expiryLevels).map(([value, item]) => ({ value, label: item.label }))]} />
        </div>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" className="border-border bg-background text-foreground hover:bg-muted"><Columns3 /> Columns</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={7} className={menuClass}>
          <DropdownMenuLabel className="mb-1 border-b border-border px-2.5 pb-2 text-xs text-muted-foreground">Visible columns</DropdownMenuLabel>
          {columns.map(([key, label]) => <DropdownMenuCheckboxItem key={key} className={popupItem} checked={!hidden.includes(key)}
            onSelect={event => event.preventDefault()}
            onCheckedChange={checked => setHidden(previous => checked ? previous.filter(column => column !== key) : [...previous, key])}>
            {label}
          </DropdownMenuCheckboxItem>)}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
    <section className={tableTheme.surface} aria-busy={updatingWarehouse}>
      <div className={tableTheme.scroll} role="region" aria-label="Expiry results" tabIndex={0}>
        <table className="w-full whitespace-nowrap text-sm">
          <thead className={tableTheme.header}><tr>
            <th scope="col" className="px-4 py-3">Medicine</th>
            {visibleColumns.map(([key, label]) => <th key={key} scope="col" className="px-4 py-3">{label}</th>)}
            <th scope="col" className="px-4 py-3 text-right">Actions</th>
          </tr></thead>
          <tbody className="divide-y divide-border">
            {filtered.slice((current - 1) * pageSize, current * pageSize).map(lot => {
              const href = `/inventory/expiry/${lot.id}`;
              const cells = {
                lot: lot.lot_number,
                expiry: formatExpiryCutoff(lot.expiry_cutoff),
                status: <span className={cn("rounded-full px-2 py-1 text-xs font-semibold", lot.expiry.tone)}>{lot.expiry.message}</span>,
                physical: lot.physical,
                saleable: lot.saleable,
                inTransit: lot.in_transit,
              };
              return <tr key={lot.id} className={tableTheme.row}>
                <td className="px-4 py-3">
                  <Link href={href} className="inline-block rounded-lg font-medium transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary">
                    <span className="block">{lot.medicine}</span>
                    <span className="block text-xs font-normal text-muted-foreground">{lot.sku}</span>
                  </Link>
                </td>
                {visibleColumns.map(([key]) => <td key={key} className="px-4 py-3">{cells[key]}</td>)}
                <td className="px-4 py-3 text-right">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="icon" variant="ghost" aria-label={`Actions for ${lot.medicine}, lot ${lot.lot_number}`} className={tableTheme.trigger}>
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" sideOffset={6} className={menuClass}>
                      <DropdownMenuLabel className="mb-1 border-b border-border px-2.5 pb-2 text-xs text-muted-foreground">Lot actions</DropdownMenuLabel>
                      <DropdownMenuItem asChild className={rowAction}><Link href={href}><Eye className="text-primary" /> View lot</Link></DropdownMenuItem>
                      {Number(lot.physical) > 0 && <DropdownMenuItem asChild className={rowAction}>
                        <Link href={`/inventory/expiry/assign?lot=${lot.id}`}><CalendarPlus className="text-primary" /> Reassign units</Link>
                      </DropdownMenuItem>}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </td>
              </tr>;
            })}
            {!filtered.length && <tr><td colSpan={visibleColumns.length + 2} className="px-4 py-8 text-center text-muted-foreground">
              {lots.length || warehouse !== "all" ? "No lots match your search or filters." : "No dated lots with stock on hand or in transit."}
            </td></tr>}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3">
        <p className="text-sm text-muted-foreground">{filtered.length} {filtered.length === 1 ? "lot" : "lots"} · Page {current} of {lastPage}</p>
        <div className="flex gap-1">
          <Button size="icon" variant="ghost" aria-label="Previous page" disabled={current === 1} onClick={() => setPage(current - 1)}><ChevronLeft /></Button>
          <Button size="icon" variant="ghost" aria-label="Next page" disabled={current === lastPage} onClick={() => setPage(current + 1)}><ChevronRight /></Button>
        </div>
      </div>
    </section>
  </>;
}
