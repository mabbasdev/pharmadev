"use client";

import { useState } from "react";
import { FileText, Printer, ReceiptText } from "lucide-react";
import Link from "@/components/ui/feature-link";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function PrintPicker({href,invoice,compact=false}: {href:string;invoice:string;compact?:boolean}) {
  const [open,setOpen]=useState(false);
  return <>
    <Button onClick={()=>setOpen(true)} aria-label={`Print receipt ${invoice}`}><Printer/>{compact?"Print":"Print Receipt"}</Button>
    <PrintDialog href={href} invoice={invoice} open={open} setOpen={setOpen}/>
  </>;
}

export function PrintDialog({href,invoice,open,setOpen}: {href:string;invoice:string;open:boolean;setOpen:(open:boolean)=>void}) {
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogContent>
      <DialogHeader><DialogTitle className="flex items-center gap-2"><Printer className="size-5 text-primary"/>Print Invoice</DialogTitle>
        <DialogDescription>Choose a print style for <strong className="text-foreground">{invoice}</strong>.</DialogDescription></DialogHeader>
      <div className="grid gap-3">
        {([{value:"modern",title:"Modern",description:"Branded A4 invoice for records and sharing.",icon:FileText},
          {value:"thermal",title:"Thermal",description:"Compact receipt for 58 mm or 80 mm paper.",icon:ReceiptText}]).map(({value,title,description,icon:Icon})=>
          <Link key={value} href={`${href}?format=${value}`} onClick={()=>setOpen(false)}
            className="flex items-center gap-3 rounded-xl border bg-background p-3 transition-colors hover:border-primary/50 hover:bg-primary/5">
            <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><Icon className="size-5"/></span>
            <span><strong className="block text-sm">{title}</strong><span className="text-xs text-muted-foreground">{description}</span></span>
          </Link>)}
      </div>
      <Button variant="outline" className="justify-self-end" onClick={()=>setOpen(false)}>Cancel</Button>
    </DialogContent>
  </Dialog>;
}
