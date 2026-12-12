"use client";

import { ArrowUpRight, ScanEye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { quickPreview, Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ActionLink } from "./ui";

export default function RecordPreview({label,href,facts}:{label:string;href:string;facts:[string,string][]}) {
  return <Sheet>
    <SheetTrigger asChild><Button size="sm" variant="outline" aria-label={`Quick view ${label}`}><ScanEye/> Quick View</Button></SheetTrigger>
    <SheetContent side="right" className={quickPreview.surface} overlayClassName={quickPreview.overlay}>
      <SheetHeader className={quickPreview.header}>
        <span className={quickPreview.icon}><ScanEye size={22}/></span>
        <div className="min-w-0"><SheetTitle className="break-words text-xl text-foreground">{label}</SheetTitle><SheetDescription>Record preview</SheetDescription></div>
      </SheetHeader>
      <div className={quickPreview.body}>
        <dl className="grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-2">
          {facts.map(([term,val])=><div key={term} className="min-w-0 bg-background p-4">
            <dt className="text-xs text-muted-foreground">{term}</dt><dd className="mt-1 break-words text-sm font-semibold">{val||"—"}</dd>
          </div>)}
        </dl>
      </div>
      <SheetFooter className={quickPreview.footer}><ActionLink href={href} primary>View full details <ArrowUpRight/></ActionLink></SheetFooter>
    </SheetContent>
  </Sheet>;
}
