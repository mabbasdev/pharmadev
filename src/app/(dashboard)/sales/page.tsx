import { redirect } from "next/navigation";
import { moduleLanding } from "@/lib/features/landing";

export default async function SalesPage() {
  redirect(await moduleLanding("/sales", "/sales/pos"));
}
