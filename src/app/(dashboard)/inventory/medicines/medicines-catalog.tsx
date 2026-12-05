"use client";

import Link from "@/components/ui/feature-link";
import { tableTheme } from "../_ledger/ui";
import { useOptimistic, useState, useTransition, type ReactNode } from "react";
import { Boxes, ChevronLeft, ChevronRight, Columns3, Eye, MoreHorizontal, Pencil, Pill, Plus, Trash2, ScanEye, ReceiptText } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { SearchInput } from "@/components/ui/search-input";
import { cn, formatCurrency } from "@/lib/utils";
import type { CatalogLookup, CatalogMedicine } from "@/lib/inventory/catalog-types";
import { formatExpiryCutoff } from "@/lib/inventory/expiry";
import { catalogColumns, type CatalogColumnKey } from "@/lib/inventory/catalog-columns";
import { saveCatalogColumns } from "./preferences-action";
import { CatalogSelect, popupItem, popupSurface } from "./catalog-fields";
import { MedicinePhoto, MedicineDetails, StockBadge } from "./medicine-details";
import { DeleteMedicineDialog } from "./delete-medicine";
import { catalogPath } from "./routes";
import { availability, medicineAvailability } from "@/lib/inventory/availability";
import StockEditor from "../stock/stock-editor";
import motion from "./catalog-motion.module.css";

const allOptions = "all";
const pageSize = 10;

function normalizeSearch(value: string) {
  return value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
}

export default function MedicinesCatalog({ medicines, options, currency, imagesEnabled, savedHiddenColumns, stockEditor }: {
  medicines: CatalogMedicine[];
  options: CatalogLookup[];
  currency: string;
  imagesEnabled: boolean;
  savedHiddenColumns: CatalogColumnKey[];
  stockEditor?: {
    warehouses: { id: string; name: string; code:string }[];
    expiries: {medicine_id:string;warehouse_id:string;nearest_expiry:string}[];
    saleable: {medicine_id:string;warehouse_id:string;quantity:number}[];
    quantities: { medicine_id: string; warehouse_id: string; quantity: number }[];
  };
}) {
  const [panel, setPanel] = useState<CatalogMedicine | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState(allOptions);
  const [brand, setBrand] = useState(allOptions);
  const [warehouse,setWarehouse] = useState(allOptions);
  const [stock, setStock] = useState(allOptions);
  const [page, setPage] = useState(1);
  const [hiddenColumns, setHiddenColumns] = useOptimistic(savedHiddenColumns);
  const [savingColumns, startColumnTransition] = useTransition();
  const [managingId, setManagingId] = useState<string | null>(null);
  const managing = medicines.find((medicine) => medicine.id === managingId);
  const [deleting, setDeleting] = useState<CatalogMedicine | null>(null);
  const price = (value: string | null) => value === null ? "—" : formatCurrency(Number(value), currency);
  const view = stockEditor ? "stock" : "medicines";
  const columnChoices = catalogColumns(view).map((column) => column.key === "status" && stockEditor ? { ...column, label: "Stock status" } : column);
  const columns = columnChoices.filter((column) => !hiddenColumns.includes(column.key));
  const needle = normalizeSearch(search);
  const barcodeNeedle = /^[0-9\s-]+$/.test(needle) ? needle.replace(/[\s-]/g, "") : "";
  const warehouseQuantities=new Map(stockEditor?.saleable.filter(row=>row.warehouse_id===warehouse).map(row=>[row.medicine_id,row.quantity]));
  const warehouseExpiries=new Map(stockEditor?.expiries.filter(row=>row.warehouse_id===warehouse).map(row=>[row.medicine_id,row.nearest_expiry]));
  const scoped=warehouse===allOptions?medicines:medicines.map(medicine=>({...medicine,
    available_quantity:warehouseQuantities.get(medicine.id)??0,nearest_expiry:warehouseExpiries.get(medicine.id)??null}));
  const filtered = scoped.filter((medicine) => {
    const matchesSearch = !needle || [medicine.name, medicine.generic_name, medicine.formula, medicine.sku, medicine.barcode]
      .some((value) => value !== null && normalizeSearch(value).includes(needle))
      || (barcodeNeedle !== "" && medicine.barcode?.includes(barcodeNeedle));
    return matchesSearch
      && (category === allOptions || medicine.category_id === category)
      && (brand === allOptions || medicine.brand_id === brand)
      && (stock === allOptions || medicineAvailability(medicine) === stock);
  });
  const lastPage = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, lastPage);
  const visible = filtered.slice((current - 1) * pageSize, current * pageSize);
  function quickView(medicine: CatalogMedicine) {
    setPanel(medicine);
    setPanelOpen(true);
  }

  function changeColumn(key: CatalogColumnKey, checked: boolean) {
    const next = checked ? hiddenColumns.filter((column) => column !== key) : [...hiddenColumns, key];
    startColumnTransition(async () => {
      setHiddenColumns(next);
      try {
        const message = await saveCatalogColumns(view, next);
        if (message) toast.error(message);
      } catch {
        toast.error("Could not save column preferences. Try again.");
      }
    });
  }

  function values(medicine: CatalogMedicine): Record<CatalogColumnKey, ReactNode> {
    return {
      type: medicine.medicine_type ? <span className="rounded-md border border-border bg-muted/40 px-2 py-1 text-xs font-medium">{medicine.medicine_type}</span> : "—",
      formula: medicine.formula || "—",
      sku: <span className="font-mono">{medicine.sku}</span>,
      category: medicine.category,
      brand: medicine.brand,
      barcode: medicine.barcode || "—",
      expiry: medicine.nearest_expiry ? formatExpiryCutoff(medicine.nearest_expiry) : "—",
      stock: medicine.available_quantity === null ? "—" : medicine.available_quantity.toLocaleString("en"),
      purchase: price(medicine.purchase_price),
      oldPurchase: price(medicine.old_purchase_price),
      selling: price(medicine.selling_price),
      prescription: medicine.requires_prescription ? "Yes" : "No",
      threshold: <span className="tabular-nums">{medicine.low_stock_threshold}</span>,
      medicineStatus: <span className={cn("rounded-full px-2.5 py-1 text-xs font-medium capitalize",
        medicine.status === "active" ? "bg-success/10 text-success" : "bg-muted text-muted-foreground")}>{medicine.status}</span>,
      status: <div className="flex flex-wrap items-center gap-1.5"><StockBadge medicine={medicine} />{!stockEditor && medicine.status === "inactive" && <span className="rounded-full bg-muted px-2 py-1 text-xs text-foreground/75">Inactive</span>}</div>,
    };
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{stockEditor ? "Stock Levels" : "Medicines"}</h1>
          <p className="mt-1 text-muted-foreground">{stockEditor ? "Enter and track warehouse quantities in individual medicine units." : "Manage your medicine catalog."}</p>
        </div>
        {stockEditor
          ? <Button asChild variant="outline"><Link href={catalogPath}>Open Medicines</Link></Button>
          : <Button asChild><Link href={`${catalogPath}/new`}><Plus /> Add Medicine</Link></Button>}
      </header>

      <div className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:flex sm:flex-wrap">
        <SearchInput aria-label="Search medicines" className="sm:flex-1 sm:basis-56"
          placeholder="Search name, formula, SKU, or barcode" value={search}
          onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
        <div className="grid gap-2 min-[570px]:grid-cols-3 sm:flex sm:flex-wrap">
          {([
            { kind: "category", selected: category, set: setCategory, label: "All categories" },
            ...(stockEditor ? [] : [{ kind: "brand", selected: brand, set: setBrand, label: "All brands" }] as const),
          ] as const).map(({ kind, selected, set, label }) => (
            <div key={kind} className="min-w-0 sm:w-40">
              <CatalogSelect label={`Filter by ${kind}`} value={selected}
                onChange={(value) => { set(value); setPage(1); }}
                items={[{ value: allOptions, label }, ...options.filter((option) => option.kind === kind).map(({ id, name }) => ({ value: id, label: name }))]} />
            </div>
          ))}
          {stockEditor && <div className="min-w-0 sm:w-44"><CatalogSelect label="Filter by warehouse code" value={warehouse}
            onChange={value=>{setWarehouse(value);setPage(1);}}
            items={[{value:allOptions,label:"All warehouses"},...stockEditor.warehouses.map(({id,code,name})=>({value:id,label:`${code} · ${name}`}))]}/></div>}
          <div className="min-w-0 sm:w-48">
            <CatalogSelect label="Filter by stock status" value={stock}
              onChange={(value) => { setStock(value); setPage(1); }}
              items={[{ value: allOptions, label: "All stock statuses" }, ...Object.entries(availability).map(([value, { label }]) => ({ value, label }))]} />
          </div>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="outline" className="border-border bg-background text-foreground hover:bg-muted dark:text-foreground"><Columns3 /> Columns</Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" sideOffset={7} className={cn(motion.popup, popupSurface, "min-w-56 max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto")}>
            <DropdownMenuLabel className="mb-1 border-b border-border px-2.5 pb-2 text-xs font-semibold text-muted-foreground">Visible columns</DropdownMenuLabel>
            {columnChoices.map(({ key, label }) => (
              <DropdownMenuCheckboxItem className={cn(popupItem, "pr-3")} key={key} checked={!hiddenColumns.includes(key)}
                disabled={savingColumns} onSelect={(event) => event.preventDefault()}
                onCheckedChange={(checked) => changeColumn(key, checked)}>
                {label}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <section className={tableTheme.surface}>
        <div className={tableTheme.scroll} role="region" aria-label="Medicine results" tabIndex={0}>
          <table className="w-full whitespace-nowrap text-sm">
            <thead className={tableTheme.header}>
              <tr>
                <th scope="col" className="px-4 py-3">Medicine</th>
                {columns.map(({ key, label }) => <th scope="col" key={key} className="px-4 py-3">{label}</th>)}
                <th scope="col" className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visible.map((medicine) => {
                const cells = values(medicine);
                return (
                  <tr key={medicine.id} className={tableTheme.row}>
                    <td className="px-4 py-3">
                      <button type="button" className="flex items-center gap-3 rounded-lg text-left transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary" onClick={() => quickView(medicine)}>
                        {imagesEnabled && <MedicinePhoto src={medicine.primary_image} size={40} />}
                        <span>
                          <span className="block font-medium">{medicine.name}</span>
                          <span className="block text-xs text-muted-foreground">{medicine.generic_name}</span>
                        </span>
                      </button>
                    </td>
                    {columns.map(({ key }) => <td key={key} className="px-4 py-3">{cells[key]}</td>)}
                    <td className="px-4 py-3 text-right">
                      {stockEditor ? (
                        <Button size="sm" variant="outline" aria-label={`Manage stock for ${medicine.name}`}
                          onClick={() => setManagingId(medicine.id)}><Boxes /> Manage stock</Button>
                      ) : <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button size="icon" variant="ghost" aria-label={`Actions for ${medicine.name}`}
                            className={tableTheme.trigger}>
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" sideOffset={6} className={cn(motion.popup, popupSurface, "min-w-52")}>
                          <DropdownMenuLabel className="mb-1 border-b border-border px-2.5 pb-2 text-xs font-semibold text-muted-foreground">Medicine actions</DropdownMenuLabel>
                          <DropdownMenuItem className={cn(popupItem, "cursor-pointer gap-3 px-3 [&_svg]:size-4 [&_svg]:shrink-0")} onSelect={() => quickView(medicine)}>
                            <ScanEye className="text-primary" /> Quick View
                          </DropdownMenuItem>
                          <DropdownMenuItem asChild className={cn(popupItem, "cursor-pointer gap-3 px-3 [&_svg]:size-4 [&_svg]:shrink-0")}>
                            <Link href={`${catalogPath}/${medicine.id}`}><Eye className="text-primary" /> View</Link>
                          </DropdownMenuItem>
                          <DropdownMenuItem asChild className={cn(popupItem, "cursor-pointer gap-3 px-3 [&_svg]:size-4 [&_svg]:shrink-0")}>
                            <Link href={`${catalogPath}/${medicine.id}#supply`}><ReceiptText className="text-primary" /> Supply and costs</Link>
                          </DropdownMenuItem>
                          <DropdownMenuItem asChild className={cn(popupItem, "cursor-pointer gap-3 px-3 [&_svg]:size-4 [&_svg]:shrink-0")}>
                            <Link href={`${catalogPath}/${medicine.id}/edit`}><Pencil className="text-primary" /> Edit</Link>
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => setDeleting(medicine)} className="mt-1 min-h-9 cursor-pointer gap-3 rounded-lg border-t border-border px-3 text-destructive focus:bg-destructive/10 focus:text-destructive [&_svg]:size-4">
                            <Trash2 /> Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>}
                    </td>
                  </tr>
                );
              })}
              {!visible.length && <tr><td colSpan={columns.length + 2} className="px-4 py-8 text-muted-foreground">No medicines match your search or filters.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3">
          <p className="text-sm text-muted-foreground">{filtered.length} medicines · Page {current} of {lastPage}</p>
          <div className="flex gap-1">
            <Button size="icon" variant="ghost" aria-label="Previous page" disabled={current === 1} onClick={() => setPage(current - 1)}><ChevronLeft /></Button>
            <Button size="icon" variant="ghost" aria-label="Next page" disabled={current === lastPage} onClick={() => setPage(current + 1)}><ChevronRight /></Button>
          </div>
        </div>
        <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground">Stock is counted in individual base units. Use Manage stock to enter the warehouse quantity.</p>
      </section>

      <Sheet open={panelOpen} onOpenChange={setPanelOpen}>
        {panel && (
          <SheetContent side="right" closeClassName="left-4 right-auto top-5" overlayClassName={cn(motion.backdrop, "bg-black/55")}
            className={cn(motion.drawer, "flex h-dvh w-[calc(100%_-_1rem)] flex-col gap-0 overflow-hidden border-border bg-card p-0 text-foreground shadow-2xl sm:max-w-2xl")}>
            <SheetHeader className="shrink-0 flex-row items-center gap-3 space-y-0 border-b border-border px-5 py-5 pl-16 text-left sm:pl-16">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary"><Pill aria-hidden className="size-5" /></span>
              <div className="min-w-0">
                <SheetTitle className="text-foreground">Quick View</SheetTitle>
                <SheetDescription className="break-words text-muted-foreground">{panel.name}</SheetDescription>
              </div>
            </SheetHeader>
            <div className={cn(motion.panelBody, "min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-7")}>
              {imagesEnabled && (
                <div className="mb-5 grid grid-cols-5 gap-2 sm:gap-3" aria-label="Medicine images">
                  {(panel.image_urls ? (JSON.parse(panel.image_urls) as string[]).slice(0, 5) : []).concat(Array<string>(5).fill("")).slice(0, 5).map((url, index) => (
                    <div key={index} className="flex aspect-square items-center justify-center overflow-hidden rounded-xl border border-border bg-muted/40">
                      {url || index === 0
                        ? <MedicinePhoto src={url} size={96} alt={url ? `${panel.name} photo ${index + 1}` : "Default medicine image"} />
                        : <Pill aria-hidden className="size-5 text-muted-foreground/45" />}
                    </div>
                  ))}
                </div>
              )}
              <MedicineDetails medicine={panel} quick />
            </div>
            <SheetFooter className="border-t border-border px-5 py-4 sm:px-7">
              <Button asChild><Link href={`${catalogPath}/${panel.id}`} onClick={() => setPanelOpen(false)}>View full details <Eye /></Link></Button>
            </SheetFooter>
          </SheetContent>
        )}
      </Sheet>
      {stockEditor && managing && <StockEditor key={managing.id} medicine={managing}
        warehouses={stockEditor.warehouses}
        quantities={Object.fromEntries(stockEditor.quantities.filter(({ medicine_id }) => medicine_id === managing.id)
          .map(({ warehouse_id, quantity }) => [warehouse_id, quantity]))}
        onClose={() => setManagingId(null)} />}
      <DeleteMedicineDialog medicine={deleting} onClose={() => setDeleting(null)} />
    </div>
  );
}
