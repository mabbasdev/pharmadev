"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/ui/feature-link";
import { ArrowLeft, Boxes, ImagePlus, Pill, Plus, Save } from "lucide-react";
import { useProjectSettings } from "@/components/providers/ProjectSettings";
import { featureState } from "@/lib/features/definitions";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import type { CatalogLookup, CatalogMedicine, MedicineImage } from "@/lib/inventory/catalog-types";
import { CatalogSelect, Field, inputTheme, LookupField, textFields } from "./catalog-fields";
import { MedicineImageInput } from "./medicine-image-input";
import { saveMedicine } from "./actions";
import { exceedsUploadBudget, uploadBudgetHint } from "@/lib/media/upload-budget";
import { catalogPath } from "./routes";

export default function MedicineEditor({ medicine, options, currency, images, uploadsEnabled }: {
  medicine?: CatalogMedicine;
  options: CatalogLookup[];
  currency: string;
  images: MedicineImage[];
  uploadsEnabled: boolean;
}) {
  const router = useRouter();
  const { policies } = useProjectSettings();
  const imageAccess = featureState("medicine_images", policies);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const back = medicine ? `${catalogPath}/${medicine.id}` : catalogPath;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (exceedsUploadBudget(form)) {
      setError(uploadBudgetHint);
      return;
    }
    setError("");
    startTransition(async () => {
      try {
        const result = await saveMedicine(form);
        if (typeof result === "string") { setError(result); return; }
        toast.success(medicine ? "Medicine updated." : "Medicine added.");
        router.push(`${catalogPath}/${result.id}`);
      } catch {
        setError("Could not save the medicine. Try again.");
      }
    });
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <Button asChild variant="ghost" className="-ml-2 h-9 px-2 text-primary dark:text-primary"><Link href={back}><ArrowLeft /> {medicine ? "Back to medicine" : "Back to medicines"}</Link></Button>
      <header>
        <h1 className="text-2xl font-bold text-foreground">{medicine ? "Edit Medicine" : "Add Medicine"}</h1>
        {medicine && <p className="mt-1 text-sm text-muted-foreground">{medicine.name} · {medicine.sku}</p>}
      </header>
      <form onSubmit={submit} className="space-y-4">
        <input type="hidden" name="id" value={medicine?.id ?? ""} />
        <fieldset disabled={pending} aria-labelledby="pill-section" className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card">
          <h2 id="pill-section" className="flex items-center gap-2.5 border-b border-border bg-muted/25 px-4 py-3 font-semibold text-foreground sm:px-5">
            <span className="grid size-8 place-items-center rounded-lg bg-primary/10 text-primary"><Pill aria-hidden className="size-4" /></span>
            Product details
          </h2>
          <div className="grid min-w-0 gap-x-5 gap-y-4 p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-3">
            {textFields.map(({ name, label, column, max, required }) => (
              <Field key={name} label={label} name={name}>
                <Input className={inputTheme} id={name} name={name} maxLength={max} required={required} defaultValue={medicine?.[column] ?? ""} />
              </Field>
            ))}
            <LookupField kind="type" label="Type" name="medicineType" value={medicine?.medicine_type_code ?? undefined} options={options} />
          </div>
        </fieldset>
        <fieldset disabled={pending} aria-labelledby="boxes-section" className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card">
          <h2 id="boxes-section" className="flex items-center gap-2.5 border-b border-border bg-muted/25 px-4 py-3 font-semibold text-foreground sm:px-5">
            <span className="grid size-8 place-items-center rounded-lg bg-primary/10 text-primary"><Boxes aria-hidden className="size-4" /></span>
            Classification and pricing
          </h2>
          <div className="grid min-w-0 gap-x-5 gap-y-4 p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-3">
            <LookupField kind="category" label="Category" name="categoryId" value={medicine?.category_id} options={options} />
            <Field label="Preferred supplier" name="supplierId">
              <CatalogSelect label="Preferred supplier" id="supplierId" name="supplierId" defaultValue={medicine?.preferred_supplier_id??"none"}
                items={[{value:"none",label:"No preferred supplier"},...options.filter(o=>o.kind==="supplier").map(o=>({value:o.id,label:o.name}))]}/>
            </Field>
            <LookupField kind="unit" label="Base unit" name="unitId" value={medicine?.base_unit_id} options={options} />
            <Field label={`Regular price (${currency})`} name="sellingPrice">
              <Input className={inputTheme} id="sellingPrice" name="sellingPrice" inputMode="decimal" required defaultValue={medicine?.selling_price ?? ""} />
            </Field>
            <Field label={`Warranty price (${currency})`} name="warrantyPrice">
              <Input className={inputTheme} id="warrantyPrice" name="warrantyPrice" inputMode="decimal"
                aria-describedby="warranty-price-help" defaultValue={medicine?.warranty_price ?? ""} />
              <p id="warranty-price-help" className="text-xs text-muted-foreground">Default for new lots and untracked stock. It must be above cost and below the regular price.</p>
              {medicine&&<label className="mt-2 flex items-start gap-2 text-xs text-muted-foreground">
                <Checkbox name="updateExistingLotWarranty"/>
                Apply this warranty price to existing named lots
              </label>}
            </Field>
            <Field label="Prescription required" name="requiresPrescription">
              <CatalogSelect label="Prescription required" id="requiresPrescription" name="requiresPrescription"
                defaultValue={medicine?.requires_prescription ? "yes" : "no"} items={[{ value: "no", label: "No" }, { value: "yes", label: "Yes" }]} />
            </Field>
            <Field label="Status" name="status">
              <CatalogSelect label="Status" id="status" name="status" defaultValue={medicine?.status ?? "active"}
                items={[{ value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }]} />
            </Field>
          </div>
        </fieldset>
        {imageAccess !== "hidden" && <fieldset disabled={pending} aria-labelledby="imageplus-section" className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card">
          <h2 id="imageplus-section" className="flex items-center gap-2.5 border-b border-border bg-muted/25 px-4 py-3 font-semibold text-foreground sm:px-5">
            <span className="grid size-8 place-items-center rounded-lg bg-primary/10 text-primary"><ImagePlus aria-hidden className="size-4" /></span>
            Medicine images
          </h2>
          <div className="space-y-3 p-4 sm:p-5">
            <p id="medicine-image-help" className="text-sm leading-5 text-muted-foreground">
              {imageAccess === "disabled" ? "Contact your administrator for access to medicine images." : uploadsEnabled ? `JPEG, PNG, or WebP. ${uploadBudgetHint}` : "Set IMAGEKIT_PRIVATE_KEY in .env.local to enable uploads. You can still save the medicine."}
            </p>
            {imageAccess === "available" && <div className="grid gap-3 sm:grid-cols-2">
              {[1, 2, 3, 4, 5].map((slot) => (
                <MedicineImageInput key={slot} slot={slot} currentUrl={images.find((image) => image.slot === slot)?.url} enabled={uploadsEnabled} />
              ))}
            </div>}
          </div>
        </fieldset>}
        {error && <p role="alert" className="rounded-xl border border-destructive/25 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
          <Button asChild variant="outline" className="border-border bg-card text-foreground hover:bg-muted dark:text-foreground"><Link href={back}>Cancel</Link></Button>
          <Button type="submit" disabled={pending}>{medicine ? <Save /> : <Plus />}{pending ? "Saving…" : "Save Medicine"}</Button>
        </div>
      </form>
    </div>
  );
}
