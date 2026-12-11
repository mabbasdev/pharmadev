"use client";
import { saveSalesReportColumns } from "./sales-preferences";
import { useRouter } from "next/navigation";
import { Columns3 } from "lucide-react";
import { CatalogSelect } from "../inventory/medicines/catalog-fields";
import { SearchInput } from "@/components/ui/search-input";
import { Button } from "@/components/ui/button";
import { DropdownMenu,DropdownMenuCheckboxItem,DropdownMenuContent,DropdownMenuLabel,DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { shipmentLabels,salesColumns,salesEvents,type SalesColumn } from "@/lib/reporting/sales-columns";
import type { SalesReportFilters } from "@/lib/reporting/data";

export function SalesFilters({filters,warehouses,sellers}:{filters:SalesReportFilters;warehouses:{code:string;name:string}[];sellers:{id:string;name:string}[]}) {
  return <>
    <SearchInput aria-label="Find a sale" name="q" placeholder="Invoice, customer or reason" defaultValue={filters.query} className="min-w-44 flex-1"/>
    {sellers.length>0&&<div className="min-w-40"><CatalogSelect label="Seller" name="seller" defaultValue={filters.seller}
      items={[{value:"all",label:"All sellers"},...sellers.map(person=>({value:person.id,label:person.name}))]}/></div>}
    <div className="min-w-40"><CatalogSelect label="Warehouse" name="warehouse" defaultValue={filters.warehouse} items={[{value:"all",label:"All warehouses"},...warehouses.map(w=>({value:w.code,label:`${w.code} · ${w.name}`}))]}/></div>
    <div className="min-w-36"><CatalogSelect label="Entry type" name="event" defaultValue={filters.event} items={[{value:"all",label:"All entry types"},...salesEvents.map(value=>({value,label:value}))]}/></div>
    <div className="min-w-36"><CatalogSelect label="Sort sales" name="sort" defaultValue={filters.sort} items={[{value:"latest",label:"Newest first"},{value:"earliest",label:"Oldest first"},{value:"warehouse",label:"By warehouse"}]}/></div>
    <div className="min-w-40"><CatalogSelect label="Shipment status" name="shipment" defaultValue={filters.shipment} items={[{value:"all",label:"All shipment statuses"},...Object.entries(shipmentLabels).map(([value,label])=>({value,label}))]}/></div>
  </>;
}
export function SalesColumns({current,query}:{current:SalesColumn[];query:string}) {
  const router=useRouter();
  return <DropdownMenu>
    <DropdownMenuTrigger asChild><Button variant="outline" className="border-border bg-background text-foreground hover:bg-muted dark:text-foreground"><Columns3/>Columns</Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="min-w-48 rounded-xl border bg-card p-1.5">
      <DropdownMenuLabel className="text-muted-foreground">Visible columns</DropdownMenuLabel>
      {salesColumns.map(column=><DropdownMenuCheckboxItem key={column} disabled={column==="Reference"||column==="Seller"} checked={current.includes(column)} onCheckedChange={checked=>{
        const url=new URLSearchParams(query);
        const next=checked?[...current,column]:current.filter(value=>value!==column);
        url.set("columns",next.join(","));
        void saveSalesReportColumns(next.join(",")).then(()=>router.replace(`/reports/sales?${url}`,{scroll:false}));
      }}>{column}</DropdownMenuCheckboxItem>)}
    </DropdownMenuContent>
  </DropdownMenu>;
}
