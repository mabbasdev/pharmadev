import Link from "@/components/ui/feature-link";
import { notFound } from "next/navigation";
import { ArrowLeft, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DeleteMedicineButton } from "../delete-medicine";
import { MedicineDetails, MedicineGallery } from "../medicine-details";
import { loadMedicinePage } from "../page-data";
import { MedicineSupply } from "../medicine-supply";
import { routeFeatureState } from "@/lib/features/definitions";
import { readProjectSettings } from "@/lib/features/settings";
import { RecordCost } from "../record-cost";
import { catalogPath } from "../routes";

export const dynamic = "force-dynamic";
export const metadata = { title: "Medicine Details" };

export default async function MedicineDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { medicine, images, imagesEnabled, options, currency } = await loadMedicinePage(id);
  if (!medicine) notFound();
  const project=await readProjectSettings();
  const expiryEnabled=!!project&&routeFeatureState("/inventory/expiry",project.policies)==="available";

  return (
    <div className="mx-auto max-w-5xl space-y-5 text-foreground">
      <Button asChild variant="ghost" className="px-0"><Link href={catalogPath}><ArrowLeft /> Back to medicines</Link></Button>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="break-words text-2xl font-bold">{medicine.name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{medicine.sku}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild><Link href={`${catalogPath}/${id}/edit`}><Pencil /> Edit Medicine</Link></Button>
          <Button asChild variant="outline"><Link href={`/inventory/batches?medicine=${id}`}>View batches</Link></Button>
          <Button asChild variant="outline"><a href="#supply">Supply and costs</a></Button>
          <DeleteMedicineButton medicine={{ id, name: medicine.name }} />
        </div>
      </header>
      <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        <h2 className="mb-4 font-semibold">Medicine details</h2>
        <MedicineDetails medicine={medicine} />
      </section>
      {imagesEnabled && <MedicineGallery images={images} name={medicine.name} />}
      <MedicineSupply id={id} currency={currency} expiryEnabled={expiryEnabled}/>
      <RecordCost id={id} options={options} currency={currency} />
    </div>
  );
}
