"use client";

import { ReportDatePicker } from "@/components/ui/report-date-picker";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle } from "@/components/ui/dialog";
import { usePosting } from "@/app/(dashboard)/inventory/_ledger/forms";
import { changeGoodsReceiptDraft } from "../../../actions";

export function ReceiptDraftControls({id,today}:{id:string;today:string}){
  const [operation,setOperation]=useState<"post"|"delete"|null>(null);
  const {submit,pending,error}=usePosting();
  return <>
    <div className="flex flex-wrap gap-2">
      <Button onClick={()=>setOperation("post")}>Post receipt</Button>
      <Button variant="outline" className="text-destructive" onClick={()=>setOperation("delete")}>Delete draft</Button>
    </div>
    <Dialog open={!!operation} onOpenChange={open=>{if(!open&&!pending)setOperation(null);}}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{operation==="post"?"Post received goods?":"Delete unreceived draft?"}</DialogTitle>
          <DialogDescription>{operation==="post"?"Confirm the stock has arrived. Posting records the goods and any supplier balance.":"This removes the draft from the active list. No stock or payments have been posted."}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={event=>{
          event.preventDefault();
          if(!operation)return;
          const date=new FormData(event.currentTarget).get("receivedOn");
          submit(async()=>({...await changeGoodsReceiptDraft(id,operation,date),
            next:operation==="post"?`/purchases/goods-received/${id}`:"/purchases/goods-received"}));
        }}>
          {operation==="post"&&<ReportDatePicker name="receivedOn" label="Received date (PKT)" initial={today}/>}
          {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={pending} onClick={()=>setOperation(null)}>Cancel</Button>
            <Button type="submit" variant={operation==="post"?"default":"destructive"} disabled={pending}>
              {pending?"Saving…":operation==="post"?"Confirm posting":"Confirm deletion"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  </>;
}
