"use client";

import { useState,useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import type { DeliveryRow,Rider } from "@/lib/inventory/delivery-directory";
import { changeDelivery } from "./actions";
import { RiderAssignment } from "./rider-assignment";

export function DeliveryActions({row,riders,canAssign=true}:{row:Pick<DeliveryRow,"id"|"status"|"reference"|"rider_id"|"rider">;riders:Pick<Rider,"id"|"name"|"verified">[];canAssign?:boolean}){
  const [pending,start]=useTransition();
  const [error,setError]=useState("");
  const router=useRouter();
  function update(status:string){
    setError("");
    start(async()=>{
      try{const result=await changeDelivery({sale:row.id,status});if(result)setError(result);else router.refresh();}
      catch{setError("Could not update this delivery.");}
    });
  }
  const next=row.status==="pending"?"dispatch":row.status==="dispatched"?"picked_up":row.status==="picked_up"?"delivered":null;
  return <div className="grid min-w-44 gap-2">
    {canAssign&&(row.status==="pending"||row.status==="dispatched")&&
      <RiderAssignment sale={row.id} reference={row.reference} riders={riders}
        current={row.rider_id?{id:row.rider_id,name:row.rider??"Assigned rider"}:null}/>}
    {next&&row.rider_id&&<Button size="sm" variant="outline" disabled={pending} onClick={()=>update(next)}>
      {next==="dispatch"?"Dispatch":next==="picked_up"?"Mark picked up":"Mark delivered"}
    </Button>}
    {error&&<p className="max-w-56 whitespace-normal text-xs text-destructive" role="alert">{error}</p>}
  </div>;
}
