"use client";
import { useSyncExternalStore,useState,useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy,Link2,Pencil,Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle } from "@/components/ui/dialog";
import type { POSCustomer,CustomerGroup } from "@/lib/inventory/shop-types";
import type { TimeRange } from "@/lib/business-period";
import { CustomerForm } from "../../_directory/customer-form";
import { changeCustomerLifecycle,generateStatementLink,revokeStatementLink } from "../../account-actions";

const subscribe=()=>()=>{};

export function ProfileControls({customer,groups,range,shareEnabled,activeShare,initialPath}:{customer:POSCustomer & {deleted_at:string|null};groups:CustomerGroup[];range:TimeRange;shareEnabled:boolean;activeShare:boolean;initialPath:string}) {
  const [dialog,setDialog]=useState<"edit"|"archive"|"delete"|"restore"|null>(null);
  const [path,setLink]=useState<string|null>(null);
  const origin=useSyncExternalStore(subscribe,()=>window.location.origin,()=>"");
  const activePath=path??initialPath;
  const link=shareEnabled&&activePath&&origin?new URL(activePath,origin).href:"";
  const [pending,start]=useTransition();
  const router=useRouter();
  if(customer.deleted_at)return null;
  function applyLifecycle() {
    if(!dialog||dialog==="edit")return;
    start(async()=>{
      try{const error=await changeCustomerLifecycle(customer.id,dialog);if(error){toast.error(error);return;}
        setLink("");setDialog(null);router.refresh();toast.success("Customer status updated.");}
      catch{toast.error("Could not update customer status.");}
    });
  }
  return <div className="space-y-3 rounded-xl border bg-card p-4">
    <div className="flex flex-wrap gap-2">
      {!customer.archived_at&&<Button variant="outline" onClick={()=>setDialog("edit")}><Pencil/>Edit profile</Button>}
      <Button variant="outline" onClick={()=>setDialog(customer.archived_at?"restore":"archive")}>{customer.archived_at?"Restore customer":"Archive customer"}</Button>
      <Button variant="outline" className="text-destructive" onClick={()=>setDialog("delete")}><Trash2/>Delete customer</Button>
      {shareEnabled&&!customer.archived_at&&<Button disabled={pending} onClick={()=>start(async()=>{
        try{const result=await generateStatementLink(customer.id,{period:range.key,from:range.from,to:range.to});
          if(result.path){setLink(result.path);router.refresh();}else toast.error(result.error);}
        catch{toast.error("Could not generate a share link.");}
      })}><Link2/>{activeShare?"Replace statement link":"Generate statement link"}</Button>}
      {shareEnabled&&(activeShare||link)&&<Button variant="outline" disabled={pending} onClick={()=>start(async()=>{
        try{const error=await revokeStatementLink(customer.id);if(error)toast.error(error);else{setLink("");router.refresh();toast.success("Link revoked.");}}
        catch{toast.error("Could not revoke statement link.");}
      })}>Revoke link</Button>}
    </div>
    {shareEnabled&&!customer.archived_at&&<p className="text-sm text-muted-foreground">Anyone with the link can view the selected period for 30 days. Replacing a link revokes the previous one.</p>}
    {shareEnabled&&activeShare&&!activePath&&<p className="text-xs text-muted-foreground">Replace this older link to make it available to copy here.</p>}
    {link&&!customer.archived_at&&<div className="flex flex-wrap items-center gap-2">
      <input className="min-w-0 flex-1 rounded-lg border bg-background p-2 text-sm" readOnly aria-label="Statement link" value={link}/>
      <Button variant="outline" onClick={()=>navigator.clipboard.writeText(link).then(()=>toast.success("Link copied.")).catch(()=>toast.error("Select the URL to copy it."))}><Copy/>Copy link</Button>
    </div>}
    <Dialog open={dialog!==null} onOpenChange={open=>{if(!open)setDialog(null);}}>
      <DialogContent>
        <DialogHeader><DialogTitle>{dialog==="edit"?"Edit customer":`${dialog==="delete"?"Delete":dialog==="restore"?"Restore":"Archive"} customer`}</DialogTitle>
          <DialogDescription>{dialog==="edit"?"Update account and delivery details.":dialog==="restore"?"Return this customer to active selection.":dialog==="delete"?"Remove this customer from the directory and revoke their share link. A settled balance is required. Invoices and audit history are retained.":"Remove this customer from active selection and revoke their public statement link. Their transaction history remains available."}</DialogDescription>
        </DialogHeader>
        {dialog==="edit"?<CustomerForm groups={groups} customer={customer} onSaved={()=>{setDialog(null);router.refresh();}}/>:
          <Button variant={dialog==="restore"?"default":"destructive"} disabled={pending} onClick={applyLifecycle}>Confirm {dialog}</Button>}
      </DialogContent>
    </Dialog>
  </div>;
}
