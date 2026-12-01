import { redirect } from "next/navigation";
import { moduleLanding } from "@/lib/features/landing";

export default async function AuthIndex() {
  redirect(await moduleLanding("/auth", "/login"));
}
