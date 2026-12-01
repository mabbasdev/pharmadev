import { redirect } from "next/navigation";
import { moduleLanding } from "@/lib/features/landing";

export default async function ReportsPage() {
  redirect(await moduleLanding("/reports", "/reports/sales"));
}
