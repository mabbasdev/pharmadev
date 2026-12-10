import { imageKitConfigured } from "@/lib/media/imagekit";
import MedicineEditor from "../medicine-editor";
import { loadMedicinePage } from "../page-data";

export const dynamic = "force-dynamic";
export const metadata = { title: "Add Medicine" };

export default async function AddMedicinePage() {
  const { currency, options, images } = await loadMedicinePage();
  return <MedicineEditor currency={currency} options={options} images={images} uploadsEnabled={await imageKitConfigured()} />;
}
