"use client";

import { ScanEye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet,SheetContent,SheetDescription,SheetFooter,SheetHeader,SheetTitle,SheetTrigger } from "@/components/ui/sheet";
import { ActionLink } from "./ui";

export default function RecordPreview({label,href,facts}:{label:string;href:string;facts:[string,string][]}) {
  return <Sheet>
    <SheetTrigger asChild><Button size="sm" variant="outline" aria-label={`Quick view ${label}`}>Quick View</Button></SheetTrigger>
    <SheetContent side="right" closeClassName="left-4 right-auto top-5" className="flex h-dvh w-[calc(100%-1rem)] flex-col gap-0 border-border bg-card p-0 sm:max-w-xl">
      <SheetHeader className="flex-row items-center gap-3 border-b border-border px-5 py-5 pl-16 text-left"><ScanEye className="size-5 text-primary"/>
        <div><SheetTitle>Quick View</SheetTitle><SheetDescription>{label}</SheetDescription></div>
      </SheetHeader>
      <dl className="grid flex-1 auto-rows-min grid-cols-2 gap-3 overflow-y-auto p-5">
        {facts.map(([term,val])=><div key={term} className="rounded-xl border border-border bg-background p-3">
          <dt className="text-xs text-muted-foreground">{term}</dt><dd className="mt-1 break-words text-sm font-semibold">{val}</dd></div>)}
      </dl>
      <SheetFooter className="border-t border-border p-4"><ActionLink href={href} primary>View full details</ActionLink></SheetFooter>
    </SheetContent>
  </Sheet>;
}
