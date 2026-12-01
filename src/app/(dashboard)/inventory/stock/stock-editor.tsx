"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Boxes, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { CatalogMedicine } from "@/lib/inventory/catalog-types";
import { CatalogSelect, Field, inputTheme } from "../medicines/catalog-fields";
import { saveStockLevels } from "./actions";

export default function StockEditor({ medicine, warehouses, quantities, onClose }: {
  medicine: CatalogMedicine;
  warehouses: { id: string; name: string }[];
  quantities: Record<string, number | undefined>;
  onClose: () => void;
}) {
  const router = useRouter();
  const [warehouse, setWarehouse] = useState(warehouses[0]?.id ?? "");
  const [quantity, setQuantity] = useState(String(quantities[warehouse] ?? ""));
  const [original] = useState({ quantities, threshold: medicine.low_stock_threshold, status: medicine.status });
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (quantity === "" && original.quantities[warehouse] !== undefined) {
      setError("Enter an available quantity. Use 0 for an empty warehouse balance.");
      return;
    }
    setError("");
    startTransition(async () => {
      try {
        const failure = await saveStockLevels({
          medicineId: medicine.id,
          warehouseId: warehouse,
          previous: { quantity: original.quantities[warehouse] ?? null, threshold: original.threshold, status: original.status },
          quantity: quantity === "" ? null : Number(quantity),
          threshold: Number(form.get("threshold")),
          status: form.get("status"),
        });
        if (failure) {
          setError(failure);
          router.refresh();
          return;
        }
        toast.success("Stock levels saved.");
        onClose();
      } catch {
        setError("Could not save stock levels. Try again.");
      }
    });
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
      <DialogContent className="max-h-[calc(100dvh_-_2rem)] overflow-y-auto border-border bg-card text-foreground sm:max-w-lg">
        <DialogHeader className="text-left">
          <span className="mb-1 grid size-9 place-items-center rounded-lg bg-primary/10 text-primary"><Boxes aria-hidden className="size-5" /></span>
          <DialogTitle>Manage stock</DialogTitle>
          <DialogDescription>{medicine.name} · {medicine.sku}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <fieldset disabled={pending || !warehouses.length} className="min-w-0 space-y-4">
            <Field name="stock-warehouse" label="Warehouse">
              <CatalogSelect id="stock-warehouse" label="Warehouse" value={warehouse}
                onChange={(id) => { setWarehouse(id); setQuantity(String(original.quantities[id] ?? "")); }}
                items={warehouses.map(({ id, name }) => ({ value: id, label: name }))} />
            </Field>
            <Field name="stock-quantity" label="Available quantity">
              <Input id="stock-quantity" className={inputTheme} type="number" min={0} max={2147483647} step={1}
                inputMode="numeric" value={quantity} placeholder="Not recorded" onChange={(event) => setQuantity(event.target.value)} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field name="stock-threshold" label="Low-stock threshold">
                <Input id="stock-threshold" name="threshold" className={inputTheme} type="number" min={0} max={2147483647}
                  step={1} inputMode="numeric" required defaultValue={medicine.low_stock_threshold} />
              </Field>
              <Field name="stock-status" label="Medicine status">
                <CatalogSelect id="stock-status" label="Medicine status" name="status" defaultValue={medicine.status}
                  items={[{ value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }]} />
              </Field>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">Quantity applies to the selected warehouse. Threshold and medicine status apply across all warehouses.</p>
          </fieldset>
          {!warehouses.length && <p role="alert" className="text-sm text-destructive">Add a warehouse before managing stock.</p>}
          {error && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
          <DialogFooter className="gap-2 border-t border-border pt-4">
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>Cancel</Button>
            <Button type="submit" disabled={pending || !warehouses.length}><Save />{pending ? "Saving…" : "Save stock levels"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
