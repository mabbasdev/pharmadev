"use client";
import { useState,useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { decideShipment } from "../_ledger/shop-actions";

export default function ShipmentDecision({id}:{id:string}){
  const [pending,start]=useTransition();
  const [error,setError]=useState("");
  const router=useRouter();
  function decide(approve:boolean){
    setError("");
    start(async()=>{
      try {const res=await decideShipment(id,approve);if(res.error)setError(res.error);else router.refresh();}
      catch {setError("Could not confirm the shipment decision.");}
    });
  }
  return <div className="space-y-2"><div className="flex flex-wrap gap-2">
    <Button type="button" disabled={pending} onClick={()=>decide(true)}>Approve and dispatch</Button>
    <Button type="button" variant="outline" disabled={pending} onClick={()=>decide(false)}>Reject request</Button>
  </div>{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}</div>;
}
