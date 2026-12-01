"use client";

import { useFeatureAccess } from "@/components/providers/ProjectSettings";
import { useState } from "react";
import Link from "@/components/ui/feature-link";
import { Copy, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SearchInput } from "@/components/ui/search-input";
import type { CatalogMedicine } from "@/lib/inventory/catalog-types";
import { catalogPath } from "./routes";

export default function CatalogInventory({ medicines }: { medicines: CatalogMedicine[] }) {
  const access = useFeatureAccess();
  const [search, setSearch] = useState("");
  const needle = search.trim().toLowerCase();
  const rows = medicines.filter((item) => (
    item.barcode !== null &&
    [item.name, item.sku, item.generic_name, item.barcode].some((value) => value?.toLowerCase().includes(needle))
  ));

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-bold">Barcode Management</h1>
          <p className="mt-1 text-sm text-muted-foreground">Barcodes saved in the Medicines catalog.</p></div>
        <Button asChild variant="outline" className="text-foreground dark:text-foreground"><Link href={catalogPath}>Open Medicines</Link></Button>
      </header>
      <div className="rounded-xl border border-border bg-card p-4">
        <SearchInput placeholder="Search medicine name, SKU, or barcode…" value={search} onChange={(event) => setSearch(event.target.value)} />
      </div>
      <section className="overflow-x-auto rounded-xl border border-border bg-card" role="region" aria-label="Barcode records" tabIndex={0}>
        <table className="w-full whitespace-nowrap text-left text-sm">
          <thead className="border-b border-border bg-muted/35 text-xs text-muted-foreground"><tr>
            {["Medicine", "SKU", "Barcode", "Actions"].map((label) => (
              <th key={label} scope="col" className="px-4 py-3">{label}</th>
            ))}
          </tr></thead>
          <tbody className="divide-y divide-border">
            {rows.map((item) => (
              <tr key={item.id} className="hover:bg-muted/30">
                <td className="px-4 py-3">
                  {access(catalogPath) === "hidden" ? <span className="font-semibold">{item.name}</span> :
                    <Link href={`${catalogPath}/${item.id}`} className="font-semibold text-primary hover:underline">{item.name}</Link>}
                </td>
                <td className="px-4 py-3 font-mono">{item.sku}</td>
                <td className="px-4 py-3 font-mono">{item.barcode}</td>
                <td className="flex gap-2 px-4 py-3">
                  <Button variant="ghost" size="sm" className="text-primary dark:text-primary" onClick={async () => {
                    try { await navigator.clipboard.writeText(item.barcode ?? ""); toast.success("Barcode copied."); }
                    catch { toast.error("Could not copy the barcode."); }
                  }}><Copy /> Copy</Button>
                  <Button asChild variant="outline" size="sm" className="text-primary dark:text-primary"><Link href={`${catalogPath}/${item.id}/edit`}><Pencil /> Edit medicine</Link></Button>
                </td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={4} className="px-4 py-10 text-center text-muted-foreground">No records match these filters.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}
