import { redirect } from "next/navigation";
import { moduleLanding } from "@/lib/features/landing";

export default async function SettingsPage() {
  redirect(await moduleLanding("/settings", "/settings/general"));
}
