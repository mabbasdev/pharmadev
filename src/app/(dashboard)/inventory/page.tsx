import { redirect } from "next/navigation";
import { moduleLanding } from "@/lib/features/landing";

export default async function InventoryPage() {
  redirect(await moduleLanding("/inventory", "/inventory/medicines"));
}
