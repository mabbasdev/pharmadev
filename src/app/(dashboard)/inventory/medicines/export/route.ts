import { readCatalog } from "@/lib/inventory/catalog";
import { catalogColumns } from "@/lib/inventory/catalog-columns";
import { catalogViewAvailable, catalogViewSchema } from "@/lib/inventory/catalog-view-server";
import { filterCatalog, medicineTableCells, medicineTableColumns } from "@/lib/inventory/catalog-selection";
import { reportDownload } from "@/lib/reporting/download";
import { formatCurrency } from "@/lib/utils";

export async function GET(request: Request) {
  if (!await catalogViewAvailable()) return new Response(null, { status: 404 });

  const params = new URL(request.url).searchParams;
  const format = params.get("format");
  if (format !== "pdf" && format !== "xlsx") return new Response("Select PDF or XLSX.", { status: 400 });

  const rawColumns = params.get("columns");
  const parsed = catalogViewSchema.safeParse({
    q: params.get("q") ?? "", category: params.get("category") ?? "all",
    brand: params.get("brand") ?? "all", supplier:params.get("supplier")??"all", stock: params.get("stock") ?? "all",
    columns: rawColumns === null ? catalogColumns("medicines").map(({ key }) => key) : rawColumns ? rawColumns.split(",") : [],
  });
  if (!parsed.success) return new Response("Choose valid medicine filters and columns.", { status: 400 });

  const { medicines, currency } = await readCatalog();
  const rows = filterCatalog(medicines, parsed.data);
  if (rows.length > 5000) return new Response("Filter to 5,000 medicines or fewer before downloading.", { status: 422 });
  const columns = medicineTableColumns(parsed.data.columns);

  return reportDownload(format, "pharmadev-medicines", "Medicines", `${rows.length} medicines · ${currency}`, {
    columns: ["Medicine", ...columns.map(({ label }) => label)],
    rows: rows.map(medicine => {
      const cells = medicineTableCells(medicine);
      return [`${medicine.name} · ${medicine.generic_name}`, ...columns.map(({ key }) => {
        const value = cells[key];
        return format === "pdf" && typeof value === "number" && (key === "purchase" || key === "oldPurchase" || key === "selling" || key === "warranty")
          ? formatCurrency(value, currency) : value;
      })];
    }),
    emptyMessage: "No medicines match the selected filters.",
  }, [], false, columns.length > 7 ? "a3" : "a4");
}
