"use client";
import { useState,useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Ellipsis, Eye, Link2, Pencil, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog,DialogContent,DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu,DropdownMenuContent,DropdownMenuItem,DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { popupItem,popupSurface } from "../../inventory/medicines/catalog-fields";
import { correctPurchaseReturnReason } from "../actions";

export function ReturnActions({id,reason,share,outstanding}:{id:string;reason:string;share?:string;outstanding?:boolean}){
  const [editing,setEditing]=useState(false),[pending,start]=useTransition();
  const router=useRouter();
  const href=`/purchases/returns/${id}`;
  async function copy(url:string){
    try { await navigator.clipboard.writeText(url);toast.success("Link copied."); }
    catch {toast.error("Could not copy the link.");}
  }
  return <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button variant="outline" size="icon" aria-label="Purchase return actions"><Ellipsis/></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={popupSurface}>
        <DropdownMenuItem className={popupItem} asChild><a href={href}><Eye/>View return</a></DropdownMenuItem>
        {outstanding&&<DropdownMenuItem className={popupItem} asChild><a href={href+"#purchase-payment"}>Record refund received</a></DropdownMenuItem>}
        <DropdownMenuItem className={popupItem} onSelect={()=>setEditing(true)}><Pencil/>Correct reason</DropdownMenuItem>
        <DropdownMenuItem className={popupItem} onSelect={()=>void copy(new URL(href,window.location.origin).href)}><Link2/>Copy workspace link</DropdownMenuItem>
        {share&&<DropdownMenuItem className={popupItem} onSelect={()=>void copy(share)}><Link2/>Copy public read-only link</DropdownMenuItem>}
        {(["pdf","xlsx"] as const).map(format=><DropdownMenuItem key={format} className={popupItem} asChild><a href={`/purchases/returns/export?id=${id}&format=${format}`}><Download/>Download {format==="pdf"?"PDF":"Excel"}</a></DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
    <Dialog open={editing} onOpenChange={setEditing}><DialogContent>
      <DialogTitle>Correct return reason</DialogTitle>
      <p className="text-sm text-muted-foreground">The original reason remains in the audit history. Stock, credits and refunds are unchanged.</p>
      <form className="grid gap-3" onSubmit={event=>{
        event.preventDefault();const value=new FormData(event.currentTarget).get("reason");
        start(async()=>{const result=await correctPurchaseReturnReason(id,value);
          if(result.error){toast.error(result.error);return;}
          setEditing(false);router.refresh();toast.success("Return reason corrected.");
        });
      }}>
        <textarea name="reason" aria-label="Corrected reason" defaultValue={reason} required minLength={3} maxLength={500} className="rounded-md border bg-background p-2"/>
        <Button disabled={pending}>Save correction</Button>
      </form>
    </DialogContent></Dialog>
  </>;
}
