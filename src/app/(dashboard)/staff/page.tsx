import { redirect } from "next/navigation";
import { moduleLanding } from "@/lib/features/landing";

export default async function StaffPage() {
  redirect(await moduleLanding("/staff", "/staff/members"));
}
