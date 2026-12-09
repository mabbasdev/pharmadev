"use client";

import { useState,useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { CatalogSelect } from "../inventory/medicines/catalog-fields";
import { changeDelivery } from "./actions";
import type { Rider } from "@/lib/inventory/delivery-directory";

export function RiderAssignment({sale,reference,current,riders}:{
  sale:string;reference:string;current:{id:string;name:string}|null;
  riders:Pick<Rider,"id"|"name"|"verified">[];
}){
  const [selected,setSelected]=useState(current?.id??"");
  const [error,setError]=useState("");
  const [pending,start]=useTransition();
  const router=useRouter();
  const options=riders.map(rider=>({value:rider.id,label:`${rider.name}${rider.verified?"":" · Unverified"}`}));
  if(current&&!riders.some(rider=>rider.id===current.id))options.unshift({value:current.id,label:`${current.name} · Inactive`});
  function assign(){
    if(!selected||selected===current?.id||pending)return;
    const rider=riders.find(rider=>rider.id===selected);
    if(!rider)return;
    setError("");
    start(async()=>{
      try{
        const result=await changeDelivery({sale,rider:rider.id});
        if(result){setError(result);return;}
        toast.success(`${rider.name} assigned to ${reference}.`);
        router.refresh();
      }catch{setError("Could not assign the delivery rider.");}
    });
  }
  if(!riders.length&&!current)return <p className="text-sm text-muted-foreground">No active riders are available.</p>;
  return <div className="grid gap-2">
    <div className="flex flex-wrap items-center gap-2">
      <div className="min-w-40 flex-1">
        <CatalogSelect label={`Delivery rider for ${reference}`} placeholder="Choose a rider" value={selected}
          disabled={pending||!riders.length} onChange={value=>{setSelected(value);setError("");}} items={options}/>
      </div>
      <Button type="button" size="sm" disabled={pending||selected===current?.id||!riders.some(rider=>rider.id===selected)}
        onClick={assign}>{pending?"Assigning…":current?"Reassign rider":"Assign rider"}</Button>
    </div>
    {error&&<p className="max-w-64 whitespace-normal text-sm text-destructive" role="alert">{error}</p>}
  </div>;
}
