"use client";
import { useState } from "react";
import { CalendarDays,ChevronLeft,ChevronRight } from "lucide-react";
import { Button } from "./button";
import { Popover,PopoverContent,PopoverTrigger } from "./popover";
import { cn } from "@/lib/utils";
import { localDay,shiftDay } from "@/lib/business-period";

const dayFormat=new Intl.DateTimeFormat("en-GB",{year:"numeric",month:"short",day:"numeric",timeZone:"UTC"});
const monthFormat=new Intl.DateTimeFormat("en-GB",{year:"numeric",month:"long",timeZone:"UTC"});

export function ReportDatePicker({id,name,label,initial,optional=false,minDate,className}:{id?:string;name:string;label:string;initial:string;optional?:boolean;minDate?:string;className?:string}) {
  const [value,setValue]=useState(initial);
  const [month,setMonth]=useState((initial||localDay()).slice(0,7));
  const [open,setOpen]=useState(false);
  const first=month+"-01",date=new Date(first+"T00:00:00Z");
  const start=shiftDay(first,-((date.getUTCDay()+6)%7));
  const [year,monthNumber]=month.split("-").map(Number);
  function go(step:number){
    setMonth(new Date(Date.UTC(year,monthNumber-1+step,1)).toISOString().slice(0,7));
  }
  return <>
    <input type="hidden" name={name} value={value}/>
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild><Button id={id} aria-label={label} type="button" variant="outline" className={cn("justify-start border-border bg-background text-foreground hover:bg-muted dark:text-foreground",className)}><CalendarDays size={15}/>{value?dayFormat.format(new Date(value+"T00:00:00Z")):"Choose date"}</Button></PopoverTrigger>
      <PopoverContent align="start" className="w-72 max-w-[calc(100vw-2rem)] rounded-xl border-border bg-card p-3 text-card-foreground" aria-label={label}>
        <div className="mb-2 flex items-center justify-between">
          <Button type="button" size="icon" variant="ghost" aria-label="Previous month" disabled={month<="2000-01"} onClick={()=>go(-1)}><ChevronLeft/></Button>
          <p aria-live="polite" className="text-sm font-semibold text-foreground">{monthFormat.format(date)}</p>
          <Button type="button" size="icon" variant="ghost" aria-label="Next month" disabled={month>="2099-12"} onClick={()=>go(1)}><ChevronRight/></Button>
        </div>
        <div className="grid grid-cols-7 text-center">
          {["Mo","Tu","We","Th","Fr","Sa","Su"].map(day=><span key={day} className="py-1 text-xs text-muted-foreground">{day}</span>)}
          {Array.from({length:42},(_,index)=>{
            const day=shiftDay(start,index);
            const outsideMonth=!day.startsWith(month);
            return <button type="button" key={day} disabled={outsideMonth||!!minDate&&day<minDate} aria-label={dayFormat.format(new Date(day+"T00:00:00Z"))}
              aria-pressed={value===day} className={cn("grid h-8 place-items-center rounded-md text-sm text-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40",outsideMonth&&"invisible",value===day&&"bg-primary font-bold !text-primary-foreground hover:bg-primary")}
              onClick={()=>{setValue(day);setOpen(false);}}>{Number(day.slice(-2))}</button>;
          })}
        </div>
        {optional&&value&&<Button type="button" size="sm" variant="ghost" className="mt-2 w-full" onClick={()=>{setValue("");setOpen(false);}}>Clear date</Button>}
      </PopoverContent>
    </Popover>
  </>;
}
