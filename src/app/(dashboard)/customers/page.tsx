import { redirect } from "next/navigation";
import { moduleLanding } from "@/lib/features/landing";

export default async function CustomersPage() {
  redirect(await moduleLanding("/customers", "/customers/all"));
}
