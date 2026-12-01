import { redirect } from "next/navigation";
import { moduleLanding } from "@/lib/features/landing";

export default async function PrescriptionsPage() {
  redirect(await moduleLanding("/prescriptions", "/prescriptions/all"));
}
