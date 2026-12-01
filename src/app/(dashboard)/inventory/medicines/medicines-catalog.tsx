"use client";

import Image from "next/image";
import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Coins, Columns3, Eye, MoreHorizontal, Pencil, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import type { CatalogLookup, CatalogMedicine, LookupKind } from "@/lib/inventory/catalog-types";
import { recordPurchaseCost, saveMedicine } from "./actions";

type CatalogDialog =
  | { kind: "add" }
  | { kind: "edit" | "view" | "cost"; medicine: CatalogMedicine };

const selectableColumns = [
  { key: "formula", label: "Formula" },
  { key: "sku", label: "SKU" },
  { key: "category", label: "Category" },
  { key: "brand", label: "Brand" },
  { key: "barcode", label: "Barcode" },
  { key: "stock", label: "Available stock" },
  { key: "purchase", label: "Reference purchase price" },
  { key: "oldPurchase", label: "Old purchase price" },
  { key: "selling", label: "Selling price" },
  { key: "prescription", label: "Prescription required" },
  { key: "status", label: "Status" },
] as const;

const textFields = [
  { name: "name", label: "Medicine name", column: "name", max: 160, required: true },
  { name: "genericName", label: "Generic name", column: "generic_name", max: 160, required: true },
  { name: "formula", label: "Formula / composition", column: "formula", max: 500, required: false },
  { name: "sku", label: "SKU", column: "sku", max: 64, required: true },
  { name: "barcode", label: "Barcode", column: "barcode", max: 32, required: false },
] as const;

const selectClass = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground";
const pageSize = 10;

function Placeholder({ size }: { size: number }) {
  return <Image src="/img/medicine-placeholder.png" alt="" width={size} height={size} className="shrink-0 rounded-lg" unoptimized />;
}

function Field({ label, name, children }: { label: string; name: string; children: ReactNode }) {
  return <div className="space-y-2"><Label htmlFor={name}>{label}</Label>{children}</div>;
}

function LookupField({ kind, label, name, value, options }: {
  kind: LookupKind; label: string; name: string; value?: string; options: CatalogLookup[];
}) {
  return (
    <Field label={label} name={name}>
      <select id={name} name={name} defaultValue={value ?? ""} required className={selectClass}>
        <option value="" disabled>Select {label.toLowerCase()}</option>
        {options.filter((option) => option.kind === kind).map((option) => (
          <option key={option.id} value={option.id}>{option.name}</option>
        ))}
      </select>
    </Field>
  );
}

export default function MedicinesCatalog({ medicines, options, currency, imagesEnabled }: {
  medicines: CatalogMedicine[];
  options: CatalogLookup[];
  currency: string;
  imagesEnabled: boolean;
}) {
  const [dialog, setDialog] = useState<CatalogDialog | null>(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [hiddenColumns, setHiddenColumns] = useState<string[]>(["brand", "barcode", "prescription"]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const formatter = new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: 4 });
  const price = (value: string | null) => value === null ? "—" : formatter.format(Number(value));
  const columns = selectableColumns.filter((column) => !hiddenColumns.includes(column.key));
  const needle = search.trim().toLowerCase();
  const filtered = medicines.filter((medicine) => {
    const matchesSearch = [medicine.name, medicine.generic_name, medicine.sku, medicine.barcode, medicine.formula, medicine.brand]
      .some((value) => value?.toLowerCase().includes(needle));
    return matchesSearch && (!category || medicine.category_id === category) && (!status || medicine.status === status);
  });
  const lastPage = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, lastPage);
  const visible = filtered.slice((current - 1) * pageSize, current * pageSize);
  const selected = dialog && "medicine" in dialog ? dialog.medicine : undefined;

  function showDialog(next: CatalogDialog) {
    setError(null);
    setDialog(next);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const recordingCost = dialog?.kind === "cost";
    setError(null);
    startTransition(async () => {
      try {
        const message = await (recordingCost ? recordPurchaseCost(form) : saveMedicine(form));
        if (message) {
          setError(message);
          return;
        }
        toast.success(recordingCost ? "Purchase cost recorded" : "Medicine saved");
        setDialog(null);
      } catch {
        setError("The request failed. Check your connection and try again.");
      }
    });
  }

  function values(medicine: CatalogMedicine): Record<(typeof selectableColumns)[number]["key"], ReactNode> {
    return {
      formula: medicine.formula || "—",
      sku: <span className="font-mono">{medicine.sku}</span>,
      category: medicine.category,
      brand: medicine.brand,
      barcode: medicine.barcode || "—",
      stock: <span title="Stock will come from inspected receipts and stock movements">—</span>,
      purchase: price(medicine.purchase_price),
      oldPurchase: price(medicine.old_purchase_price),
      selling: price(medicine.selling_price),
      prescription: medicine.requires_prescription ? "Yes" : "No",
      status: <span className={cn("rounded-full px-2 py-1 text-xs capitalize", medicine.status === "active" ? "bg-success/10 text-success" : "bg-muted text-muted-foreground")}>{medicine.status}</span>,
    };
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Medicines</h1>
          <p className="mt-1 text-muted-foreground">Manage your medicine catalog.</p>
        </div>
        <Button onClick={() => showDialog({ kind: "add" })}><Plus /> Add Medicine</Button>
      </header>

      <div className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:flex sm:flex-wrap">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" />
          <Input aria-label="Search medicines" className="pl-9" placeholder="Search name, formula, SKU, or barcode" value={search}
            onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
        </div>
        <select aria-label="Filter by category" value={category} className={cn(selectClass, "sm:w-auto")}
          onChange={(event) => { setCategory(event.target.value); setPage(1); }}>
          <option value="">All categories</option>
          {options.filter((option) => option.kind === "category").map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
        </select>
        <select aria-label="Filter by status" value={status} className={cn(selectClass, "sm:w-auto")}
          onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="outline"><Columns3 /> Columns</Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="border-border bg-card text-foreground">
            {selectableColumns.map(({ key, label }) => (
              <DropdownMenuCheckboxItem className="focus:bg-muted focus:text-foreground" key={key} checked={!hiddenColumns.includes(key)}
                onCheckedChange={(checked) => setHiddenColumns((previous) => checked ? previous.filter((column) => column !== key) : [...previous, key])}>
                {label}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <section className="min-w-0 rounded-xl border border-border bg-card">
        <div className="overflow-x-auto rounded-t-xl">
          <table className="w-full whitespace-nowrap text-sm">
            <thead className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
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
                  <tr key={medicine.id} className="transition-colors hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <button type="button" className="flex items-center gap-3 text-left hover:underline" onClick={() => showDialog({ kind: "view", medicine })}>
                        {imagesEnabled && <Placeholder size={40} />}
                        <span>
                          <span className="block font-medium text-foreground">{medicine.name}</span>
                          <span className="block text-xs text-muted-foreground">{medicine.generic_name} · {medicine.base_unit}</span>
                        </span>
                      </button>
                    </td>
                    {columns.map(({ key }) => <td key={key} className="px-4 py-3">{cells[key]}</td>)}
                    <td className="px-4 py-3 text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" aria-label={`Actions for ${medicine.name}`}><MoreHorizontal /></Button></DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="border-border bg-card text-foreground">
                          <DropdownMenuItem className="focus:bg-muted focus:text-foreground" onSelect={() => showDialog({ kind: "view", medicine })}><Eye /> View</DropdownMenuItem>
                          <DropdownMenuItem className="focus:bg-muted focus:text-foreground" onSelect={() => showDialog({ kind: "edit", medicine })}><Pencil /> Edit</DropdownMenuItem>
                          <DropdownMenuItem className="focus:bg-muted focus:text-foreground" onSelect={() => showDialog({ kind: "cost", medicine })}><Coins /> Record purchase cost</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                );
              })}
              {!visible.length && <tr><td colSpan={columns.length + 2} className="px-4 py-8 text-muted-foreground">No medicines found.</td></tr>}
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
        <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground">Available stock will appear once warehouse receiving and inspection are connected.</p>
      </section>

      <Dialog open={dialog !== null} onOpenChange={(open) => { if (!open && !pending) setDialog(null); }}>
        {dialog && (
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>{({ add: "Add Medicine", edit: "Edit Medicine", view: "Medicine Details", cost: "Record Purchase Cost" })[dialog.kind]}</DialogTitle>
              <DialogDescription>{dialog.kind === "cost" ? "Record a supplier unit cost without receiving stock." : selected?.name ?? "Enter the product’s catalog details."}</DialogDescription>
            </DialogHeader>

            {dialog.kind === "view" && selected && (
              <>
                {imagesEnabled && <Placeholder size={80} />}
                <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
                  <div><dt className="text-muted-foreground">Generic name</dt><dd>{selected.generic_name}</dd></div>
                  {selectableColumns.map(({ key, label }) => (
                    <div key={key} className="min-w-0 break-words">
                      <dt className="text-muted-foreground">{label}</dt><dd>{values(selected)[key]}</dd>
                    </div>
                  ))}
                  <div><dt className="text-muted-foreground">Base unit</dt><dd>{selected.base_unit}</dd></div>
                  <div><dt className="text-muted-foreground">Latest recorded cost</dt><dd>{price(selected.latest_purchase_price)}</dd></div>
                  <div><dt className="text-muted-foreground">Latest supplier</dt><dd>{selected.latest_supplier ?? "—"}</dd></div>
                </dl>
                <DialogFooter><Button variant="outline" onClick={() => setDialog(null)}>Close</Button></DialogFooter>
              </>
            )}

            {(dialog.kind === "add" || dialog.kind === "edit") && (
              <form onSubmit={submit} className="space-y-4">
                <input type="hidden" name="id" value={selected?.id ?? ""} />
                <div className="grid gap-4 sm:grid-cols-2">
                  {textFields.map(({ name, label, column, max, required }) => (
                    <Field key={name} label={label} name={name}>
                      <Input id={name} name={name} maxLength={max} required={required} defaultValue={selected?.[column] ?? ""} />
                    </Field>
                  ))}
                  <LookupField kind="category" label="Category" name="categoryId" value={selected?.category_id} options={options} />
                  <LookupField kind="brand" label="Brand" name="brandId" value={selected?.brand_id} options={options} />
                  <LookupField kind="unit" label="Base unit" name="unitId" value={selected?.base_unit_id} options={options} />
                  <Field label={`Selling price (${currency})`} name="sellingPrice"><Input id="sellingPrice" name="sellingPrice" inputMode="decimal" required defaultValue={selected?.selling_price ?? ""} /></Field>
                  <Field label="Prescription required" name="requiresPrescription">
                    <select id="requiresPrescription" name="requiresPrescription" className={selectClass} defaultValue={selected?.requires_prescription ? "yes" : "no"}>
                      <option value="no">No</option><option value="yes">Yes</option>
                    </select>
                  </Field>
                  <Field label="Status" name="status">
                    <select id="status" name="status" className={selectClass} defaultValue={selected?.status ?? "active"}>
                      <option value="active">Active</option><option value="inactive">Inactive</option>
                    </select>
                  </Field>
                </div>
                {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                <DialogFooter><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save Medicine"}</Button></DialogFooter>
              </form>
            )}

            {dialog.kind === "cost" && selected && (
              <form onSubmit={submit} className="space-y-4">
                <input type="hidden" name="medicineId" value={selected.id} />
                <p className="text-sm text-muted-foreground">Reference price · {price(selected.purchase_price)} per {selected.base_unit.toLowerCase()}</p>
                <LookupField kind="supplier" label="Supplier" name="supplierId" options={options} />
                <Field label={`New unit cost (${currency})`} name="amount"><Input id="amount" name="amount" inputMode="decimal" required /></Field>
                <label className="flex items-start gap-2 text-sm">
                  <input className="mt-1 accent-primary" type="checkbox" name="updateReference" />
                  <span>Use this cost as the new reference purchase price<span className="block text-muted-foreground">The previous reference moves to Old purchase price. Leave unchecked to keep both reference prices as they are.</span></span>
                </label>
                {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                <DialogFooter><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Record Cost"}</Button></DialogFooter>
              </form>
            )}
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
