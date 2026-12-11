"use client";

import Link from "@/components/ui/feature-link";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { POSCustomer } from "@/lib/inventory/shop-types";

export function CustomerQuickView({ customer, onClose,restricted=false }: { restricted?:boolean;customer: POSCustomer | null; onClose: () => void }) {
  return <Sheet open={!!customer} onOpenChange={open=>{ if (!open) onClose(); }}>
    {customer && <SheetContent side="right" className="flex w-full flex-col overflow-auto border-border bg-card text-card-foreground sm:max-w-lg">
      <SheetHeader className="border-b p-5 pr-12 text-left">
        <SheetTitle>{customer.name}</SheetTitle>
        <SheetDescription>{customer.kind === "pharmacy" ? "Pharmacy" : "Individual"} · {customer.archived_at ? "Archived" : "Active"}</SheetDescription>
      </SheetHeader>
      <dl className="grid grid-cols-2 gap-4 p-5 text-sm">
        {[
          ["Customer ID", customer.customer_code], ["Group", customer.group_name],
          ["Phone", customer.phone], ["Email", customer.contact_email],
          ["Contact person", customer.contact_name], ["Delivery address", customer.delivery_address],
          ...(customer.kind === "pharmacy" ? [["Pharmacy licence", customer.license_number], ["Licence expiry", customer.license_expires_on]] : []),
        ].map(([label, value]) => <div key={label} className="min-w-0">
          <dt className="font-medium text-muted-foreground">{label}</dt>
          <dd className="mt-1 break-words">{value || "—"}</dd>
        </div>)}
      </dl>
      <SheetFooter className="border-t p-5">
        {!restricted&&!customer.archived_at && <Button variant="outline" asChild><Link href={`/customers/all/${customer.id}/edit`}>Edit customer</Link></Button>}
        <Button asChild><Link href={`/customers/all/${customer.id}`}>Open profile</Link></Button>
      </SheetFooter>
    </SheetContent>}
  </Sheet>;
}
