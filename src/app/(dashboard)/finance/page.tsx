import { redirect } from "next/navigation";
import { moduleLanding } from "@/lib/features/landing";

export default async function FinancePage() {
  redirect(await moduleLanding("/finance", "/finance/payments"));
}
