"use client";

import { useRouter } from "next/navigation";
import type { CustomerGroup } from "@/lib/inventory/shop-types";
import { CustomerForm } from "../../_directory/customer-form";

export function NewCustomerForm({ groups }: { groups: CustomerGroup[] }) {
  const router = useRouter();
  return <CustomerForm standalone groups={groups} onSaved={({ id }) => router.replace(`/customers/all/${id}`)}/>;
}
