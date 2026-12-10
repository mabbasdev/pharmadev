import Link from "@/components/ui/feature-link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ArrowLeft, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { workspaceConfigured } from "@/lib/db/development";
import { readCatalogFeatures } from "@/lib/features/settings";
import { readCatalog, readMedicineHistory, readMedicineImages } from "@/lib/inventory/catalog";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { MedicineDetails, MedicineGallery, StockBadge } from "../../medicines/medicine-details";

export const dynamic = "force-dynamic";
export const metadata = { title: "Medicine Record" };

const eventLabels: Record<string, string> = {
  baseline: "Initial history snapshot",
  added: "Medicine added",
  updated: "Medicine updated",
  archived: "Medicine archived",
  stock: "Warehouse availability changed",
};

export default async function HistoryDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!workspaceConfigured() || !z.uuid().safeParse(id).success) notFound();
  const flags = await readCatalogFeatures();
  if (!flags.medicine_history) notFound();
  const { medicines: [medicine] } = await readCatalog(id, true);
  if (!medicine) notFound();
  const [{ events, costs }, images] = await Promise.all([
    readMedicineHistory(id),
    flags.medicine_images ? readMedicineImages(id, true) : [],
  ]);

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <Button asChild variant="ghost" className="text-primary dark:text-primary"><Link href="/inventory/medicine-history"><ArrowLeft /> Back to Medicine History</Link></Button>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="text-2xl font-bold">{medicine.name}</h1><p className="mt-1 text-sm text-muted-foreground">{medicine.sku} · {medicine.archived_at ? "Archived" : medicine.status}</p></div>
        <StockBadge medicine={medicine} />
      </header>
      <section className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-6">
        <h2 className="font-semibold">Catalog record</h2>
        <MedicineDetails medicine={medicine} />
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <div><dt className="text-muted-foreground">Added</dt><dd>{formatDateTime(medicine.created_at)}</dd></div>
          <div><dt className="text-muted-foreground">Last updated</dt><dd>{formatDateTime(medicine.updated_at)}</dd></div>
          <div><dt className="text-muted-foreground">Archived</dt><dd>{medicine.archived_at ? formatDateTime(medicine.archived_at) : "—"}</dd></div>
        </dl>
      </section>
      {flags.medicine_images && <MedicineGallery images={images} name={medicine.name} />}
      <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        <h2 className="mb-4 flex items-center gap-2 font-semibold"><History aria-hidden className="size-4 text-primary" /> Catalog activity</h2>
        <ol className="space-y-3">
          {events.map((event, index) => {
            const snapshot = JSON.parse(event.snapshot) as {
              name: string; sku: string; generic_name: string; status: string; barcode: string | null;
              formula: string | null; selling_price: number; low_stock_threshold: number;
              warehouse?: string; previous_quantity?: number | null; available_quantity?: number | null;
            };
            return <li key={index} className="rounded-xl border border-border bg-background px-4 py-3">
              <details>
                <summary className="cursor-pointer text-sm font-semibold">{eventLabels[event.event_type]} <span className="ml-2 font-normal text-muted-foreground">{formatDateTime(event.recorded_at)}</span></summary>
                <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                  {Object.entries(event.event_type === "stock" ? {
                    Warehouse: snapshot.warehouse, "Previous quantity": snapshot.previous_quantity ?? "Not recorded",
                    "Available quantity": snapshot.available_quantity ?? "Not recorded",
                  } : {
                    Name: snapshot.name, SKU: snapshot.sku, "Generic name": snapshot.generic_name, Status: snapshot.status,
                    Barcode: snapshot.barcode, Formula: snapshot.formula, "Selling price": formatCurrency(snapshot.selling_price, medicine.currency),
                    "Low stock threshold": snapshot.low_stock_threshold,
                  }).map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="break-words">{value ?? "—"}</dd></div>)}
                </dl>
              </details>
            </li>;
          })}
        </ol>
      </section>
      <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        <h2 className="mb-4 font-semibold">Purchase cost history</h2>
        {costs.length ? <ul className="divide-y divide-border">{costs.map((cost, index) => (
          <li key={index} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <div><p className="font-semibold">{cost.supplier}</p><p className="text-xs text-muted-foreground">{formatDateTime(cost.recorded_at)} · {cost.updates_reference ? "Reference price updated" : "Reference price kept"}</p></div>
            <p className="font-semibold">{formatCurrency(Number(cost.amount), medicine.currency)}</p>
          </li>
        ))}</ul> : <p className="text-sm text-muted-foreground">No purchase costs have been recorded.</p>}
      </section>
    </div>
  );
}
