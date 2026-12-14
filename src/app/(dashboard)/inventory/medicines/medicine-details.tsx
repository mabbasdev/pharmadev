import Image from "next/image";
import { cn, formatCurrency } from "@/lib/utils";
import { availability, medicineAvailability } from "@/lib/inventory/availability";
import type { CatalogMedicine, MedicineImage } from "@/lib/inventory/catalog-types";

export function MedicinePhoto({ src, size, alt = "" }: { src?: string | null; size: number; alt?: string }) {
  return <Image unoptimized src={src || "/img/medicine-placeholder.png"} width={size} height={size} alt={alt} className="aspect-square shrink-0 rounded-lg border border-border bg-background object-cover" />;
}

export function MedicineGallery({ images, name }: { images: MedicineImage[]; name: string }) {
  const items = images.length ? images : [{ slot: 1, url: "" }];
  return (
    <section aria-label="Medicine images" className="rounded-2xl border border-border bg-card p-4 sm:p-6">
      <h2 className="mb-4 font-semibold">Medicine images</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {items.map(({ slot, url }) => (
          <figure key={slot} className="min-w-0 space-y-2">
            <MedicinePhoto src={url} size={160} alt={url ? `${name}, ${slot === 1 ? "primary image" : `secondary image ${slot - 1}`}` : `${name} placeholder`} />
            <figcaption className="text-xs text-muted-foreground">{slot === 1 ? "Primary image" : `Secondary image ${slot - 1}`}</figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

export function StockBadge({ medicine }: { medicine: CatalogMedicine }) {
  const { label, tone } = availability[medicineAvailability(medicine)];
  return <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold", tone)}><span aria-hidden className="size-1.5 rounded-full bg-current" />{label}</span>;
}

export function MedicineDetails({ medicine, quick = false }: { medicine: CatalogMedicine; quick?: boolean }) {
  const price = (value: string | null) => value === null ? "—" : formatCurrency(Number(value), medicine.currency);
  const cells = [
    ["Generic name", medicine.generic_name], ["Formula", medicine.formula], ["SKU", medicine.sku],
    ["Type", medicine.medicine_type], ["Category", medicine.category], ["Preferred supplier", medicine.preferred_supplier], ["Regular price", price(medicine.selling_price)], ["Warranty price", medicine.warranty_price ? price(medicine.warranty_price) : "Not configured"],
    ["Status", medicine.status], ["Reference purchase price", price(medicine.purchase_price)],
    ["Available stock", medicine.available_quantity?.toLocaleString("en") ?? "Not recorded"],
  ];
  if (!quick) cells.push(
    ["Barcode", medicine.barcode], ["Base unit", medicine.base_unit], ["Prescription required", medicine.requires_prescription ? "Yes" : "No"],
    ["Old purchase price", price(medicine.old_purchase_price)], ["Latest recorded cost", price(medicine.latest_purchase_price)],
    ["Latest supplier", medicine.latest_supplier],
  );

  return (
    <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
      {cells.map(([label, value]) => (
        <div key={label} className={cn("min-w-0 rounded-xl border border-border bg-background p-3", quick && ["Status", "Reference purchase price", "Available stock"].includes(label ?? "") && "sm:col-span-1 bg-muted/40")}>
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="mt-1 break-words font-medium">{label === "Status" ? <span className="flex flex-wrap items-center gap-1.5 capitalize">{value}<StockBadge medicine={medicine} /></span> : value || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
