"use client";

import { ArrowUpRight, Building2, ContactRound, MapPin, Pencil, UserRound } from "lucide-react";
import Link from "@/components/ui/feature-link";
import { Button } from "@/components/ui/button";
import { quickPreview, Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { mapsDirections } from "@/lib/inventory/delivery";
import type { POSCustomer } from "@/lib/inventory/shop-types";

function Details({title,fields}:{title:string;fields:Array<[string,string|null|undefined]>}){
  return <section className="space-y-3">
    <h3 className="font-semibold">{title}</h3>
    <dl className="grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-2">
      {fields.map(([label,value])=><div key={label} className="min-w-0 bg-background px-4 py-3">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="mt-1 break-words text-sm font-medium">{value||"—"}</dd>
      </div>)}
    </dl>
  </section>;
}

export function CustomerQuickView({customer,onClose,restricted=false}:{restricted?:boolean;customer:POSCustomer|null;onClose:()=>void}){
  const pharmacy=customer?.kind==="pharmacy";
  const Icon=pharmacy?Building2:UserRound;
  const map=customer&&(customer.delivery_address||customer.delivery_lat!=null&&customer.delivery_lng!=null)
    ? mapsDirections({address:customer.delivery_address??"",lat:customer.delivery_lat??null,lng:customer.delivery_lng??null}) : "";
  return <Sheet open={!!customer} onOpenChange={open=>{if(!open)onClose();}}>
    {customer&&<SheetContent side="right" className={quickPreview.surface} overlayClassName={quickPreview.overlay}>
      <SheetHeader className={quickPreview.header}>
        <span className={quickPreview.icon}><Icon size={23}/></span>
        <div className="min-w-0">
          <SheetTitle className="break-words text-xl text-foreground">{customer.name}</SheetTitle>
          <SheetDescription>{pharmacy?"Pharmacy":"Individual"}{customer.customer_code&&` · ${customer.customer_code}`}</SheetDescription>
          <span className={customer.archived_at?"mt-2 inline-flex rounded-full bg-muted px-2.5 py-1 text-xs":"mt-2 inline-flex rounded-full bg-success/10 px-2.5 py-1 text-xs font-medium text-success"}>{customer.archived_at?"Archived":"Active"}</span>
        </div>
      </SheetHeader>
      <div className={quickPreview.body}>
        <div className="grid grid-cols-2 gap-3">
          <Details title="Customer group" fields={[[ "Group",customer.group_name ]]}/>
          <Details title="Discount" fields={[[ "At checkout",`${Number(customer.discount)}%` ]]}/>
        </div>
        <Details title="Contact information" fields={[[ "Phone",customer.phone ],[ "Email",customer.contact_email ],[ "Contact person",customer.contact_name ]]}/>
        {pharmacy&&<Details title="Pharmacy license" fields={[[ "License number",customer.license_number ],[ "Expiry date",customer.license_expires_on ]]}/>}
        <Details title="Delivery" fields={[[ "Address",customer.delivery_address ]]}/>
        {map&&<Button variant="outline" asChild><a href={map} target="_blank" rel="noreferrer"><MapPin/> Open in Maps</a></Button>}
      </div>
      <SheetFooter className={quickPreview.footer}>
        {!restricted&&!customer.archived_at&&<Button variant="outline" asChild><Link href={`/customers/all/${customer.id}/edit`} onClick={onClose}><Pencil/> Edit customer</Link></Button>}
        <Button asChild><Link href={`/customers/all/${customer.id}`} onClick={onClose}><ContactRound/> Open profile <ArrowUpRight/></Link></Button>
      </SheetFooter>
    </SheetContent>}
  </Sheet>;
}
