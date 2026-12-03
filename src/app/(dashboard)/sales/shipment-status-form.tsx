"use client";
import { useState,useTransition } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { shipmentLabels } from "@/lib/reporting/sales-columns";
import { CatalogSelect } from "../inventory/medicines/catalog-fields";
import { setShipmentStatus } from "./open-sale-actions";

export function ShipmentStatusForm({id,status,paid,editable}:{id:string;status:string;paid:boolean;editable:boolean}) {
  const [target,setTarget]=useState("");
  const [pending,start]=useTransition();
  const router=useRouter();
  const current=shipmentLabels[status as keyof typeof shipmentLabels]??"Pending shipment";
  const choices=status==="walk_in"||status==="delivered"?[]:status==="picked_up"?["delivered"]:status==="dispatched"?(paid?["picked_up"]:[]):status==="collection"?["pending"]:["collection",...(paid?["picked_up"]:[])];
  return <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
    <div className="flex items-center gap-3"><Truck className="size-4" aria-hidden/><div><h2 className="text-sm font-semibold">Shipment</h2><p className="text-sm text-muted-foreground">{current}</p></div></div>
    {editable&&choices.length>0&&<div className="flex flex-wrap items-center gap-2">
      <CatalogSelect label="Change shipment status" value={target||"none"} onChange={setTarget} items={[{value:"none",label:"Change status"},...choices.map(value=>({value,label:shipmentLabels[value as keyof typeof shipmentLabels]}))]}/>
      <Button disabled={pending||!choices.includes(target)} onClick={()=>start(async()=>{
        const error=await setShipmentStatus(id,target);
        if(error)toast.error(error);else{setTarget("");router.refresh();toast.success("Shipment updated.");}
      })}>Update</Button>
    </div>}
  </div>;
}
