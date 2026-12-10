import { imageKitConfigured } from "@/lib/media/imagekit";
import MedicineEditor from "../../medicine-editor";
import { loadMedicinePage } from "../../page-data";

export const dynamic = "force-dynamic";
export const metadata = { title: "Edit Medicine" };

export default async function EditMedicinePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { currency, options, images, medicine } = await loadMedicinePage(id);
  return <MedicineEditor medicine={medicine} currency={currency} options={options} images={images} uploadsEnabled={await imageKitConfigured()} />;
}
