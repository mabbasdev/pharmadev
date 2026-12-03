"use client";
import { useState,useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy,Link2,Pencil,Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle } from "@/components/ui/dialog";
import type { POSCustomer,CustomerGroup } from "@/lib/inventory/shop-types";
import type { TimeRange } from "@/lib/business-period";
import { CustomerForm } from "../../_directory/customer-form";
import { archiveCustomer,generateStatementLink,revokeStatementLink } from "../../account-actions";

export function ProfileControls({customer,groups,range,shareEnabled,activeShare}:{customer:POSCustomer;groups:CustomerGroup[];range:TimeRange;shareEnabled:boolean;activeShare:boolean}) {
  const [dialog,setDialog]=useState<"edit"|"archive"|null>(null);
  const [link,setLink]=useState("");
  const [pending,start]=useTransition();
  const router=useRouter();
  if(customer.archived_at)return null;
  function archive() {
    start(async()=>{
      try{const error=await archiveCustomer(customer.id);if(error){toast.error(error);return;}
        setDialog(null);router.refresh();toast.success("Customer archived.");}
      catch{toast.error("Could not archive customer.");}
    });
  }
  return <div className="space-y-3 rounded-xl border bg-card p-4">
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" onClick={()=>setDialog("edit")}><Pencil/>Edit profile</Button>
      <Button variant="outline" className="text-destructive" onClick={()=>setDialog("archive")}><Trash2/>Archive customer</Button>
      {shareEnabled&&<Button disabled={pending} onClick={()=>start(async()=>{
        try{const result=await generateStatementLink(customer.id,{period:range.key,from:range.from,to:range.to});
          if(result.path){setLink(new URL(result.path,window.location.origin).href);router.refresh();}else toast.error(result.error);}
        catch{toast.error("Could not generate a share link.");}
      })}><Link2/>{activeShare?"Replace statement link":"Generate statement link"}</Button>}
      {(activeShare||link)&&<Button variant="outline" disabled={pending} onClick={()=>start(async()=>{
        try{const error=await revokeStatementLink(customer.id);if(error)toast.error(error);else{setLink("");router.refresh();toast.success("Link revoked.");}}
        catch{toast.error("Could not revoke statement link.");}
      })}>Revoke link</Button>}
    </div>
    {shareEnabled&&<p className="text-sm text-muted-foreground">Anyone with the link can view the selected period for 30 days. Replacing a link revokes the previous one.</p>}
    {link&&<div className="flex flex-wrap items-center gap-2">
      <input className="min-w-0 flex-1 rounded-lg border bg-background p-2 text-sm" readOnly aria-label="Statement link" value={link}/>
      <Button variant="outline" onClick={()=>navigator.clipboard.writeText(link).then(()=>toast.success("Link copied.")).catch(()=>toast.error("Select the URL to copy it."))}><Copy/>Copy link</Button>
    </div>}
    <Dialog open={dialog!==null} onOpenChange={open=>{if(!open)setDialog(null);}}>
      <DialogContent>
        <DialogHeader><DialogTitle>{dialog==="edit"?"Edit customer":"Archive customer"}</DialogTitle>
          <DialogDescription>{dialog==="edit"?"Update account and delivery details.":"Remove this customer from active selection and revoke their public statement link. Their transaction history remains available."}</DialogDescription>
        </DialogHeader>
        {dialog==="edit"?<CustomerForm groups={groups} customer={customer} onSaved={()=>{setDialog(null);router.refresh();}}/>:
          <Button variant="destructive" disabled={pending} onClick={archive}>Archive customer</Button>}
      </DialogContent>
    </Dialog>
  </div>;
}
