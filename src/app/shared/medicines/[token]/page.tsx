import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { tableTheme } from "@/app/(dashboard)/inventory/_ledger/ui";
import { readCatalog } from "@/lib/inventory/catalog";
import { catalogViewAvailable } from "@/lib/inventory/catalog-view-server";
import { readCatalogShare } from "@/lib/inventory/catalog-share";
import { filterCatalog, medicineTableCells, medicineTableColumns, publicMedicineColumns } from "@/lib/inventory/catalog-selection";
import { formatCurrency } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Shared medicines · PharmaDev",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const pageSize = 50;

export default async function SharedMedicines({ params, searchParams }: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { token } = await params;
  const view = readCatalogShare(token);
  if (!view || !await catalogViewAvailable()) notFound();

  const { medicines, currency } = await readCatalog();
  const rows = filterCatalog(medicines, view);
  const columns = medicineTableColumns(publicMedicineColumns(view.columns));
  const last = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(last, Math.max(1, Math.floor(Number((await searchParams).page) || 1)));
  return <main className="mx-auto max-w-7xl space-y-4 px-4 py-6 sm:px-8">
    <header>
      <h1 className="text-2xl font-bold">Medicines</h1>
      <p className="mt-1 text-sm text-muted-foreground">Read-only catalog · {rows.length} matching medicines</p>
    </header>
    <section className={tableTheme.surface}>
      <div className={tableTheme.scroll} role="region" aria-label="Shared medicine results" tabIndex={0}>
        <table className="w-full text-sm">
          <thead className={tableTheme.header}><tr>
            <th scope="col" className="px-4 py-3">Medicine</th>
            {columns.map(({ key, label }) => <th key={key} scope="col" className="px-4 py-3">{label}</th>)}
          </tr></thead>
          <tbody className="divide-y divide-border">
            {rows.slice((current - 1) * pageSize, current * pageSize).map(medicine => {
              const cells = medicineTableCells(medicine);
              return <tr key={medicine.id} className={tableTheme.row}>
                <td className="px-4 py-3"><span className="font-medium">{medicine.name}</span><br />
                  <span className="text-xs text-muted-foreground">{medicine.generic_name}</span></td>
                {columns.map(({ key }) => <td key={key} className="px-4 py-3">
                  {key === "selling" ? formatCurrency(medicine.selling_price, currency) : cells[key] ?? "—"}
                </td>)}
              </tr>;
            })}
            {!rows.length && <tr><td colSpan={columns.length + 1} className="p-6 text-center text-muted-foreground">
              No medicines match the shared filters.
            </td></tr>}
          </tbody>
        </table>
      </div>
    </section>
    {last > 1 && <nav className="flex flex-wrap items-center gap-4 text-sm" aria-label="Catalog pages">
      {current > 1 && <Link className="underline" href={`?page=${current - 1}`}>Previous</Link>}
      <span>Page {current} of {last}</span>
      {current < last && <Link className="underline" href={`?page=${current + 1}`}>Next</Link>}
    </nav>}
  </main>;
}
