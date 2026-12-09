import { redirect } from "next/navigation";
import { moduleLanding } from "@/lib/features/landing";
export default async function Page(){redirect(await moduleLanding("/delivery","/delivery/orders"));}
