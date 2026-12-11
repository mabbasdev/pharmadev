"use client";

import { useState,useSyncExternalStore,useTransition } from "react";
import { usePathname,useRouter,useSearchParams } from "next/navigation";
import { useDebouncedCallback } from "./use-delivery-search";
import { Button } from "@/components/ui/button";
import { SearchInput } from "@/components/ui/search-input";
import Link from "@/components/ui/feature-link";
import { DropdownMenu,DropdownMenuCheckboxItem,DropdownMenuContent,DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { CatalogSelect,popupSurface } from "../inventory/medicines/catalog-fields";
import { ActionLink, Header, tableTheme } from "../inventory/_ledger/ui";
import { deliveryCell,deliveryColumns,deliveryStatuses,selectedDeliveryColumns,type DeliveryColumn } from "@/lib/inventory/delivery-table";
import { shipmentLabel } from "@/lib/inventory/sales-invoice-display";
import type { DeliveryRow,Rider } from "@/lib/inventory/delivery-directory";
import { changeDelivery } from "./actions";
import { RiderAssignment } from "./rider-assignment";

const preferenceKey="pharmadev-delivery-columns";
function subscribe(listener:()=>void){
  window.addEventListener("storage",listener);window.addEventListener(preferenceKey,listener);
  return ()=>{window.removeEventListener("storage",listener);window.removeEventListener(preferenceKey,listener);};
}
const readColumns=()=>localStorage.getItem(preferenceKey);
const serverColumns=()=>null;

function DeliveryActions({row,riders}:{row:DeliveryRow;riders:Pick<Rider,"id"|"name"|"verified">[]}){
  const [pending,start]=useTransition();
  const [error,setError]=useState("");
  const router=useRouter();
  function update(status:string){
    setError("");
    start(async()=>{
      try{const result=await changeDelivery({sale:row.id,status});if(result)setError(result);else router.refresh();}
      catch{setError("Could not update this delivery.");}
    });
  }
  const next=row.status==="pending"?"dispatch":row.status==="dispatched"?"picked_up":row.status==="picked_up"?"delivered":null;
  return <div className="grid min-w-44 gap-2">
    {(row.status==="pending"||row.status==="dispatched")&&riders.length>0&&
      <RiderAssignment sale={row.id} reference={row.reference} riders={riders}
        current={row.rider_id?{id:row.rider_id,name:row.rider??"Assigned rider"}:null}/>}
    {next&&row.rider_id&&<Button size="sm" variant="outline" disabled={pending} onClick={()=>update(next)}>
      {next==="dispatch"?"Dispatch":next==="picked_up"?"Mark picked up":"Mark delivered"}
    </Button>}
    {error&&<p className="max-w-56 whitespace-normal text-xs text-destructive" role="alert">{error}</p>}
  </div>;
}

const pageSize=20;
export default function DeliveriesTable({rows,riders=[],riderId,status,query,restricted=false}:{
  rows:DeliveryRow[];riders?:Pick<Rider,"id"|"name"|"verified">[];riderId?:string;restricted?:boolean;status:string;query:string;
}){
  const router=useRouter(),pathname=usePathname(),params=useSearchParams();
  const [search,setSearch]=useState(query);
  const [pagination,setPagination]=useState({query,status,page:1});
  const [pending,start]=useTransition();
  const rawColumns=useSyncExternalStore(subscribe,readColumns,serverColumns);
  const columns=selectedDeliveryColumns(rawColumns);
  const last=Math.max(1,Math.ceil(rows.length/pageSize));
  const page=pagination.query===query&&pagination.status===status?Math.min(pagination.page,last):1;
  function filter(q:string,filterStatus:string){
    const next=new URLSearchParams(params);
    if(q.trim())next.set("q",q.trim());else next.delete("q");
    if(filterStatus&&filterStatus!=="all")next.set("status",filterStatus);else next.delete("status");
    start(()=>router.replace(next.size?`${pathname}?${next}`:pathname,{scroll:false}));
  }
  const searchSoon=useDebouncedCallback(filter);
  const exportParams=new URLSearchParams({q:query,status,columns:columns.join(",")});
  if(riderId)exportParams.set("rider",riderId);
  const exportActions=<>
    <Button asChild variant="outline"><a href={`/delivery/orders/export?format=pdf&${exportParams}`}>Download PDF</a></Button>
    <Button asChild variant="outline"><a href={`/delivery/orders/export?format=xlsx&${exportParams}`}>Download Excel</a></Button>
  </>;
  return <section className="space-y-4" aria-busy={pending}>
    {!riderId&&<Header title="Deliveries" description={restricted?"Track shipments for your sales.":"Assign riders and track customer shipments."} actions={<>
      {exportActions}
      <ActionLink href="/delivery/riders">Delivery personnel</ActionLink>
    </>}/>}
    <div className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:flex sm:flex-wrap">
      <SearchInput aria-label="Search deliveries" className="sm:flex-1 sm:basis-52" maxLength={160} placeholder="Search invoice, customer, rider or seller"
        value={search} onChange={event=>{setSearch(event.target.value);searchSoon(event.target.value,status);}}/>
      {!riderId&&<div className="sm:w-48"><CatalogSelect label="Filter by delivery status" value={status||"all"}
        onChange={value=>searchSoon(search,value,0)}
        items={[{value:"all",label:"All delivery statuses"},...deliveryStatuses.map(value=>({value,label:shipmentLabel(value)}))]}/></div>}
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="outline">Columns</Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className={popupSurface}>
          {Object.entries(deliveryColumns).map(([key,label])=><DropdownMenuCheckboxItem key={key} checked={columns.includes(key as DeliveryColumn)}
            onSelect={event=>event.preventDefault()} onCheckedChange={checked=>{
              const next=checked?[...columns,key]:columns.filter(value=>value!==key);
              localStorage.setItem(preferenceKey,next.join(","));
              window.dispatchEvent(new Event(preferenceKey));
            }}>{label}</DropdownMenuCheckboxItem>)}
        </DropdownMenuContent>
      </DropdownMenu>
      {riderId&&exportActions}
    </div>
    <section className={tableTheme.surface}>
      <div className={tableTheme.scroll} role="region" tabIndex={0} aria-label="Delivery results">
        <table className="w-full text-sm">
          <thead className={tableTheme.header}><tr><th className="px-4 py-3">Invoice</th>
            {columns.map(key=><th key={key} className="px-4 py-3">{deliveryColumns[key]}</th>)}
            {!riderId&&<th className="px-4 py-3">Actions</th>}</tr></thead>
          <tbody className="divide-y divide-border">
            {rows.slice((page-1)*pageSize,page*pageSize).map(row=><tr key={row.id} className={tableTheme.row}>
              <td className="px-4 py-3 font-semibold"><Link href={`/sales/invoices/${row.id}/receipt`} className="whitespace-nowrap underline-offset-4 hover:underline">{row.reference}</Link></td>
              {columns.map(key=><td key={key} className="px-4 py-3">{deliveryCell(row,key)}</td>)}
              {!riderId&&<td className="px-4 py-3">{row.status!=="delivered"?<DeliveryActions key={row.rider_id??"unassigned"} row={row} riders={riders}/>:"—"}</td>}
            </tr>)}
            {!rows.length&&<tr><td className="p-6 text-center text-muted-foreground" colSpan={columns.length+(riderId?1:2)}>No matching deliveries.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t p-3 text-sm">
        <span>{rows.length>5000?"Showing up to 5,001. Refine your search.":`${rows.length} deliveries`} · Page {page} of {last}</span>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" disabled={page===1} onClick={()=>setPagination({query,status,page:page-1})}>Previous</Button>
          <Button size="sm" variant="outline" disabled={page===last} onClick={()=>setPagination({query,status,page:page+1})}>Next</Button>
        </div>
      </div>
    </section>
  </section>;
}
