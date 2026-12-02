"use client";
import { useRef,useState,useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2,Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AlertDialog,AlertDialogCancel,AlertDialogContent,AlertDialogDescription,AlertDialogFooter,AlertDialogHeader,AlertDialogTitle,AlertDialogTrigger } from "@/components/ui/alert-dialog";
import type { Warehouse } from "@/lib/inventory/ledger-types";
import { CatalogSelect } from "../medicines/catalog-fields";
import { deleteWarehouse,requestShipment } from "../_ledger/shop-actions";

export function DeleteWarehouse({warehouse,others}:{warehouse:Warehouse;others:Warehouse[]}){
  const router=useRouter();
  const [open,setOpen]=useState(false);
  const [destination,setDestination]=useState("");
  const [error,setError]=useState("");
  const [pending,start]=useTransition();
  const request=useRef<{id:string;reference:string}|null>(null);
  const stocked=Number(warehouse.physical)>0||Number(warehouse.legacy)>0;
  function submit(){
    setError("");
    start(async()=>{
      try {
        if(stocked){
          request.current??={id:crypto.randomUUID(),reference:`MOVE-${crypto.randomUUID().slice(0,13).replace("-","").toUpperCase()}`};
          const result=await requestShipment(request.current.id,{warehouseId:warehouse.id,destinationId:destination,reference:request.current.reference,relocate:true,items:[]});
          if(result.error){if(!result.uncertain)request.current=null;setError(result.error);return;}
          router.push(`/inventory/transfers/${result.id}`);
        }else{
          const result=await deleteWarehouse(warehouse.id,warehouse.version);
          if(result.error){setError(result.error);return;}
          router.push("/inventory/warehouses");
        }
        setOpen(false);
      }catch{setError("Could not confirm the action. Try again with the same details.");}
    });
  }
  return <AlertDialog open={open} onOpenChange={v=>{if(!pending){setOpen(v);setError("");}}}>
    <AlertDialogTrigger asChild><Button variant="outline" className="text-destructive dark:text-destructive"><Trash2/> Delete warehouse</Button></AlertDialogTrigger>
    <AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle>{stocked?"Move stock before deleting":"Delete warehouse?"}</AlertDialogTitle>
        <AlertDialogDescription>{stocked
          ? "Create a relocation request for all stock. Approve the dispatch and confirm receipt before deleting this warehouse."
          : "The warehouse will disappear from selection lists. Shipment and sales records will still show its name."}</AlertDialogDescription>
      </AlertDialogHeader>
      {stocked&&(others.length?<CatalogSelect label="Move stock to" value={destination} onChange={v=>{setDestination(v);}}
        placeholder="Choose destination warehouse" items={others.map(w=>({value:w.id,label:w.name}))}/>:<p className="text-sm text-muted-foreground">Add another active warehouse before moving the stock.</p>)}
      {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
      <AlertDialogFooter><AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
        <Button type="button" variant={stocked?"default":"destructive"} disabled={pending||(stocked&&!destination)} onClick={submit}>
          {stocked?<Truck/>:<Trash2/>}{pending?"Saving…":stocked?"Request stock relocation":"Delete warehouse"}
        </Button>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}
