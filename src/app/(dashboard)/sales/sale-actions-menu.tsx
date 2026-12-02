"use client";

import { useRef, useState, useTransition } from "react";
import { Eye, MoreHorizontal, Printer, RotateCcw, Trash2 } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import Link from "@/components/ui/feature-link";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useFeatureAccess } from "@/components/providers/ProjectSettings";
import { formatCurrency } from "@/lib/utils";
import { CatalogSelect, popupItem, popupSurface } from "../inventory/medicines/catalog-fields";
import { Field } from "../inventory/_ledger/ui";
import { changeSale } from "./sales-actions";
import { PrintDialog } from "./print-picker";

type SaleAction = "refund" | "delete";

export function SaleActionsMenu({id,invoice,paid,currency,status,archived=false}: {
  id:string;invoice:string;paid:string|null;currency:string;status:string|null;archived?:boolean;
}) {
  const router=useRouter(),pathname=usePathname(),access=useFeatureAccess();
  const [printing,setPrinting]=useState(false);
  const [action,setAction]=useState<SaleAction|null>(null);
  const [method,setMethod]=useState("cash");
  const [restock,setRestock]=useState(false);
  const [error,setError]=useState("");
  const [pending,start]=useTransition();
  const key=useRef<string|null>(null);
  function open(next:SaleAction) {
    key.current=crypto.randomUUID();setAction(next);setMethod("cash");setRestock(false);setError("");
  }
  const href="/sales/all/"+id;
  const hasPayment=Number(paid)>0;
  const reversed=status==="Refunded";
  const returnAccess=access("/sales/returns");
  return <>
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild><Button variant="outline" size="sm" className="size-9 px-0" aria-label={`Actions for ${invoice}`}><MoreHorizontal/></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6} className={`w-44 ${popupSurface}`}>
        {pathname!==href && <DropdownMenuItem className={popupItem} asChild><Link href={href}><Eye/>View Details</Link></DropdownMenuItem>}
        <DropdownMenuItem className={popupItem} onSelect={()=>setPrinting(true)}><Printer/>Print Receipt</DropdownMenuItem>
        {!archived&&returnAccess!=="hidden"&&<DropdownMenuItem className={popupItem} disabled={!hasPayment||reversed||returnAccess!=="available"} onSelect={()=>open("refund")}><RotateCcw/>Issue Refund</DropdownMenuItem>}
        {!archived&&<><DropdownMenuSeparator/><DropdownMenuItem className={`${popupItem} text-destructive`} onSelect={()=>open("delete")}><Trash2/>Delete Sale</DropdownMenuItem></>}
      </DropdownMenuContent>
    </DropdownMenu>
    <PrintDialog href={href+"/receipt"} invoice={invoice} open={printing} setOpen={setPrinting}/>
    <Dialog open={action!==null} onOpenChange={value=>{if(!pending&&!value)setAction(null);}}>
      <DialogContent>
        <DialogHeader><DialogTitle>{action==="refund"?"Issue full refund":"Delete sale"}</DialogTitle><DialogDescription>
          {action==="refund" ? `Record a refund of ${formatCurrency(paid??"0",currency)} for ${invoice} and close any remaining balance.` :
            hasPayment&&!reversed ? "Issue a refund for the recorded payment before deleting this sale." :
              `Remove ${invoice} from the sales and invoice lists. The transaction remains in the audit history.`}
        </DialogDescription></DialogHeader>
        {(action==="refund"||!hasPayment||reversed)&&<form className="space-y-4" onSubmit={event=>{
          event.preventDefault();
          const reason=String(new FormData(event.currentTarget).get("reason"));
          setError("");
          if(!action||!key.current)return;
          const requestId=key.current;
          start(async()=>{
            try {
              const message=await changeSale({saleId:id,requestId,action,reason,method:action==="refund"?method:null,restock});
              if(message){setError(message);return;}
              setAction(null);
              if(action==="delete"&&pathname===href)router.push("/sales/all");else router.refresh();
            } catch {setError("Could not confirm the update. Retry with the same details.");}
          });
        }}>
          <fieldset disabled={pending} className="space-y-3">
            <Field label="Reason"><textarea name="reason" required maxLength={500} rows={3} className="w-full rounded-lg border bg-background p-2 text-sm"/></Field>
            {action==="refund"&&<Field label="Refund method"><CatalogSelect label="Refund method" value={method} onChange={setMethod} disabled={pending}
              items={[{value:"cash",label:"Cash"},{value:"card",label:"Card"},{value:"mobile",label:"Mobile"}]}/></Field>}
            {!reversed&&<label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1 accent-primary" checked={restock} onChange={e=>setRestock(e.target.checked)}/>
              Return the units to stock. Confirm the items are in the warehouse and eligible to sell.
            </label>}
          </fieldset>
          {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2"><Button variant="outline" type="button" disabled={pending} onClick={()=>setAction(null)}>Cancel</Button>
            <Button variant="destructive" type="submit" disabled={pending}>{pending?"Saving…":action==="refund"?"Record refund":"Delete sale"}</Button></div>
        </form>}
      </DialogContent>
    </Dialog>
  </>;
}
