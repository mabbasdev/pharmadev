"use client";

import { useRef, useState, useTransition } from "react";
import { Eye, MoreHorizontal, Printer, RotateCcw, Trash2 } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import Link from "@/components/ui/feature-link";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useFeatureAccess } from "@/components/providers/ProjectSettings";
import { popupItem, popupSurface } from "../inventory/medicines/catalog-fields";
import motion from "../inventory/medicines/catalog-motion.module.css";
import { Field,tableTheme } from "../inventory/_ledger/ui";
import { changeSale } from "./sales-actions";
import { PrintDialog } from "./print-picker";

export function SaleActionsMenu({id,invoice,paid,status,archived=false}: {
  id:string;invoice:string;paid:string|null;status:string|null;archived?:boolean;
}) {
  const router=useRouter(),pathname=usePathname(),access=useFeatureAccess();
  const [printing,setPrinting]=useState(false);
  const [deleting,setDeleting]=useState(false);
  const [restock,setRestock]=useState(false);
  const [error,setError]=useState("");
  const [pending,start]=useTransition();
  const key=useRef<string|null>(null);
  function open() {
    key.current=crypto.randomUUID();setDeleting(true);setRestock(false);setError("");
  }
  const href="/sales/all/"+id;
  const hasPayment=Number(paid)>0;
  const reversed=status==="Refunded"||status==="Revised";
  const returnAccess=access("/sales/returns");
  const itemClass=`${popupItem} cursor-pointer gap-3 px-3 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-primary`;
  return <>
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild><Button variant="ghost" size="sm" className={tableTheme.trigger} aria-label={`Actions for ${invoice}`}><MoreHorizontal/></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6} className={`min-w-52 ${popupSurface} ${motion.popup}`}>
        <DropdownMenuLabel className="mb-1 border-b px-2.5 pb-2 text-xs text-muted-foreground">Sale actions</DropdownMenuLabel>
        {pathname!==href && <DropdownMenuItem className={itemClass} asChild><Link href={href}><Eye/>View Details</Link></DropdownMenuItem>}
        <DropdownMenuItem className={itemClass} onSelect={()=>setPrinting(true)}><Printer/>Print Receipt</DropdownMenuItem>
        {!archived&&returnAccess==="available"&&!reversed&&<DropdownMenuItem className={itemClass} asChild>
          <Link href={`/sales/returns/new/${id}`}><RotateCcw/>Issue Refund</Link>
        </DropdownMenuItem>}
        {!archived&&<><DropdownMenuSeparator/><DropdownMenuItem className={`${itemClass} text-destructive [&_svg]:!text-destructive`} onSelect={open}><Trash2/>Delete Sale</DropdownMenuItem></>}
      </DropdownMenuContent>
    </DropdownMenu>
    <PrintDialog href={href+"/receipt"} invoice={invoice} open={printing} setOpen={setPrinting}/>
    <Dialog open={deleting} onOpenChange={value=>{if(!pending&&!value)setDeleting(false);}}>
      <DialogContent>
        <DialogHeader><DialogTitle>Delete sale</DialogTitle><DialogDescription>
          {status==="Partially refunded" ? "Refund all remaining items before deleting this sale." : hasPayment&&!reversed ? "Issue a refund for the recorded payment before deleting this sale." :
              `Remove ${invoice} from the sales and invoice lists. The transaction remains in the audit history.`}
        </DialogDescription></DialogHeader>
        {(status!=="Partially refunded"&&(!hasPayment||reversed))&&<form className="space-y-4" onSubmit={event=>{
          event.preventDefault();
          const reason=String(new FormData(event.currentTarget).get("reason"));
          setError("");
          if(!key.current)return;
          const requestId=key.current;
          start(async()=>{
            try {
              const message=await changeSale({saleId:id,requestId,action:"delete",reason,method:null,restock});
              if(message){setError(message);return;}
              setDeleting(false);
              if(pathname===href)router.push("/sales/all");else router.refresh();
            } catch {setError("Could not confirm the update. Retry with the same details.");}
          });
        }}>
          <fieldset disabled={pending} className="space-y-3">
            <Field label="Reason"><textarea name="reason" required maxLength={500} rows={3} className="w-full rounded-lg border bg-background p-2 text-sm"/></Field>
            {!reversed&&<label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1 accent-primary" checked={restock} onChange={e=>setRestock(e.target.checked)}/>
              Return the units to stock. Confirm the items are in the warehouse and eligible to sell.
            </label>}
          </fieldset>
          {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2"><Button variant="outline" type="button" disabled={pending} onClick={()=>setDeleting(false)}>Cancel</Button>
            <Button variant="destructive" type="submit" disabled={pending}>{pending?"Saving…":"Delete sale"}</Button></div>
        </form>}
      </DialogContent>
    </Dialog>
  </>;
}
