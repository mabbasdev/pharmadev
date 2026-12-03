"use client";
import { useState,type ReactNode } from "react";
import { CalendarDays } from "lucide-react";
import { Button } from "./button";
import { ReportDatePicker } from "./report-date-picker";
import { CatalogSelect } from "@/app/(dashboard)/inventory/medicines/catalog-fields";
import { periods,type TimeRange } from "@/lib/business-period";

export function PeriodFilter({range,path,defaultOrder,extra,customerChoices,customer="all",showAll=true,children}:{range:TimeRange;path:string;defaultOrder?:string;extra?:Record<string,string>;customerChoices?:{value:string;label:string}[];customer?:string;showAll?:boolean;children?:ReactNode}) {
  const [selected,setSelected]=useState<string>(range.key);
  return <form action={path} method="get" className="flex flex-wrap items-end gap-3">
    {Object.entries(extra??{}).map(([key,value])=><input key={key} type="hidden" name={key} value={value}/>)}
    <label className="grid min-w-36 gap-1.5 text-xs font-semibold text-muted-foreground">Period
      <CatalogSelect label="Period" name="period" value={selected} onChange={setSelected}
        items={Object.entries(periods).filter(([key])=>showAll||key!=="all").map(([value,label])=>({value,label}))}/>
    </label>
    {customerChoices&&<label className="grid min-w-40 gap-1.5 text-xs font-semibold text-muted-foreground">Customer
      <CatalogSelect label="Customer" name="customer" defaultValue={customer}
        items={[{value:"all",label:"All customers"},...customerChoices]}/>
    </label>}
    {selected==="custom"&&<>
      <label className="grid gap-1.5 text-xs font-semibold text-muted-foreground">From<ReportDatePicker name="from" label="Start date" initial={range.from}/></label>
      <label className="grid gap-1.5 text-xs font-semibold text-muted-foreground">To<ReportDatePicker name="to" label="End date" initial={range.to}/></label>
    </>}
    {defaultOrder&&<label className="grid gap-1.5 text-xs font-semibold text-muted-foreground">Date order
      <CatalogSelect label="Date order" name="order" defaultValue={defaultOrder}
        items={[{value:"desc",label:"Newest first"},{value:"asc",label:"Oldest first"}]}/>
    </label>}
    {children}
    <Button type="submit" variant="outline"><CalendarDays/>Apply</Button>
  </form>;
}
