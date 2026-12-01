"use client";

import { useState } from "react";
import Link from "@/components/ui/feature-link";
import { ArrowUpRight, ChevronLeft, ChevronRight, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SearchInput } from "@/components/ui/search-input";
import { formatDateTime } from "@/lib/utils";
import type { CatalogMedicine } from "@/lib/inventory/catalog-types";
import { CatalogSelect } from "../medicines/catalog-fields";
import { StockBadge } from "../medicines/medicine-details";

const pageSize = 20;

export default function HistoryTable({ medicines }: { medicines: CatalogMedicine[] }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);
  const needle = search.trim().toLowerCase();
  const filtered = medicines.filter((medicine) => (
    [medicine.name, medicine.sku, medicine.generic_name, medicine.formula, medicine.barcode].some((value) => value?.toLowerCase().includes(needle))
    && (filter === "all" || (medicine.archived_at ? "archived" : medicine.status) === filter)
  ));
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages);

  return (
    <div className="min-w-0 space-y-5">
      <header className="flex items-center gap-3">
        <span className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary"><History aria-hidden className="size-5" /></span>
        <div><h1 className="text-2xl font-bold">Medicine History</h1><p className="text-sm text-muted-foreground">Review current and archived catalog records.</p></div>
      </header>
      <div className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-[1fr_12rem]">
        <SearchInput placeholder="Search medicine records…" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
        <CatalogSelect label="Filter by record status" value={filter} onChange={(value) => { setFilter(value); setPage(1); }}
          items={[{ value: "all", label: "All records" }, { value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }, { value: "archived", label: "Archived" }]} />
      </div>
      <section className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="overflow-x-auto" role="region" aria-label="Medicine records" tabIndex={0}>
          <table className="w-full whitespace-nowrap text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground"><tr>
              {["Medicine", "Record status", "Stock status", "Available units", "Added", "Last updated", "Archived"].map((label) => <th key={label} scope="col" className="px-4 py-3">{label}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-border">
              {filtered.slice((current - 1) * pageSize, current * pageSize).map((medicine) => (
                <tr key={medicine.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3"><Link href={`/inventory/medicine-history/${medicine.id}`} className="inline-flex items-center gap-2 font-semibold text-primary hover:underline">{medicine.name}<ArrowUpRight className="size-3.5" /></Link><p className="text-xs text-muted-foreground">{medicine.sku} · {medicine.category}</p></td>
                  <td className="px-4 py-3 capitalize">{medicine.archived_at ? "Archived" : medicine.status}</td>
                  <td className="px-4 py-3"><StockBadge medicine={medicine} /></td>
                  <td className="px-4 py-3">{medicine.available_quantity?.toLocaleString("en") ?? "—"}</td>
                  <td className="px-4 py-3">{formatDateTime(medicine.created_at)}</td>
                  <td className="px-4 py-3">{formatDateTime(medicine.updated_at)}</td>
                  <td className="px-4 py-3">{medicine.archived_at ? formatDateTime(medicine.archived_at) : "—"}</td>
                </tr>
              ))}
              {!filtered.length && <tr><td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">No medicine records match these filters.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 text-sm text-muted-foreground">
          <p>{filtered.length} records · Page {current} of {pages}</p>
          <div className="flex gap-1">
            <Button size="icon" variant="ghost" aria-label="Previous page" disabled={current === 1} onClick={() => setPage(current - 1)}><ChevronLeft /></Button>
            <Button size="icon" variant="ghost" aria-label="Next page" disabled={current === pages} onClick={() => setPage(current + 1)}><ChevronRight /></Button>
          </div>
        </div>
      </section>
    </div>
  );
}
