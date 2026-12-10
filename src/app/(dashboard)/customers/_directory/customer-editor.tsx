"use client";

import { useRouter } from "next/navigation";
import type { CustomerGroup, POSCustomer } from "@/lib/inventory/shop-types";
import { CustomerForm } from "./customer-form";

export function CustomerEditor({ groups, customer }: { groups: CustomerGroup[]; customer?: POSCustomer }) {
  const router = useRouter();
  return <CustomerForm standalone groups={groups} customer={customer}
    onSaved={({ id }) => { router.replace(`/customers/all/${id}`); router.refresh(); }}/>;
}
