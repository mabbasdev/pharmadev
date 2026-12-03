"use client";

import type { ReactNode } from "react";
import { CreditCard, Layers, Tag, Tags, type LucideIcon } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { CatalogLookup, LookupKind } from "@/lib/inventory/catalog-types";
import { availability } from "@/lib/inventory/availability";
import motion from "./catalog-motion.module.css";

export const textFields = [
  { name: "name", label: "Medicine name", column: "name", max: 160, required: true },
  { name: "genericName", label: "Generic name", column: "generic_name", max: 160, required: true },
  { name: "formula", label: "Formula / composition", column: "formula", max: 500, required: false },
  { name: "sku", label: "SKU", column: "sku", max: 64, required: true },
  { name: "barcode", label: "Barcode", column: "barcode", max: 32, required: false },
] as const;

export const inputTheme = "border-border bg-background text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:border-primary focus-visible:ring-primary/30";

export function CatalogSelect({ label, id, name, value, defaultValue, placeholder, onChange, items, disabled }: {
  label: string;
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  placeholder?: string;
  disabled?: boolean;
  onChange?: (value: string) => void;
  items: { value: string; label: string }[];
}) {
  const Icon = selectIcons[label];
  return (
    <Select name={name} value={value} defaultValue={defaultValue} onValueChange={onChange} required={Boolean(name)} disabled={disabled}>
      <SelectTrigger id={id} aria-label={label}
        className={cn(
          "group h-10 min-w-0 gap-2 rounded-lg border-border bg-background text-left text-foreground ring-offset-background transition-colors hover:bg-muted focus:border-primary focus:ring-primary/30 data-[state=open]:border-primary/50 data-[placeholder]:text-muted-foreground [&>svg]:shrink-0 [&>svg]:transition-transform motion-reduce:[&>svg]:transition-none [&[data-state=open]>svg]:rotate-180",
          Icon && "pl-0",
        )}>
        <span className="flex min-w-0 flex-1 items-center gap-2">
          {Icon && <span className="grid h-5 w-9 shrink-0 place-items-center border-r border-border text-primary"><Icon aria-hidden className="size-4" /></span>}
          <span className="min-w-0 flex-1 truncate text-left"><SelectValue placeholder={placeholder} /></span>
        </span>
      </SelectTrigger>
      <SelectContent sideOffset={5} className={cn(motion.popup, popupSurface, "z-[60] max-h-[min(20rem,var(--radix-select-content-available-height))]")}>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value} className={cn(popupItem, "data-[state=checked]:font-semibold data-[state=checked]:text-primary")}>
            <span className="inline-flex items-center gap-2">
              {label === "Filter by stock status" && Object.hasOwn(availability, item.value) && (
                <span aria-hidden className={cn("size-2 rounded-full bg-current", availability[item.value as keyof typeof availability].tone.split(" ")[1])} />
              )}
              {item.label}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
export const popupSurface = "rounded-xl border-border bg-card p-1.5 text-foreground shadow-xl shadow-black/15";
export const popupItem = "min-h-9 rounded-lg transition-colors hover:bg-muted focus:bg-muted focus:text-foreground data-[highlighted]:bg-muted data-[highlighted]:text-foreground";
const selectIcons: Partial<Record<string, LucideIcon>> = { "Filter by category": Tags, "Filter by brand": Tag, "Filter by stock status": Layers, "Payment status": CreditCard };

export function Field({ label, name, children }: { label: string; name: string; children: ReactNode }) {
  return <div className="grid min-w-0 gap-2"><Label className="leading-5 text-foreground" htmlFor={name}>{label}</Label>{children}</div>;
}

export function LookupField({ kind, label, name, value, options }: {
  kind: LookupKind; label: string; name: string; value?: string; options: CatalogLookup[];
}) {
  return (
    <Field label={label} name={name}>
      <CatalogSelect label={label} id={name} name={name} defaultValue={value}
        placeholder={`Select ${label.toLowerCase()}`}
        items={options.filter((option) => option.kind === kind).map(({ id, name }) => ({ value: id, label: name }))} />
    </Field>
  );
}
