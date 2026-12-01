import { redirect } from "next/navigation";
import { moduleLanding } from "@/lib/features/landing";

export default async function PurchasesPage() {
  redirect(await moduleLanding("/purchases", "/purchases/orders"));
}
