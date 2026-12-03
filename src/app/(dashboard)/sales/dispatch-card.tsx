"use client";

import { useState,useTransition } from "react";
import { MapPin,Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { mapsDirections,type DeliveryLocation } from "@/lib/inventory/delivery";
import { dispatchSale } from "./sales-actions";

export function DispatchCard({id,location:initial,canDispatch}:{id:string;location:DeliveryLocation|null;canDispatch:boolean}) {
  const [location,setLocation]=useState(initial);
  const [pending,start]=useTransition();
  const [message,setMessage]=useState("");
  const url=location?mapsDirections(location):"";
  async function share() {
    try {
      if(navigator.share){await navigator.share({title:"Delivery directions",url});return;}
      await navigator.clipboard.writeText(url);
      setMessage("Rider link copied.");
    }catch(error){if(!(error instanceof Error&&error.name==="AbortError"))setMessage("Open the Google Maps link to share it.");}
  }
  return <section className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
    <h2 className="flex items-center gap-2 font-semibold"><MapPin className="size-4 text-primary"/>Rider dispatch</h2>
    {location ? <>
      <p className="text-sm text-muted-foreground">Dispatched · {location.address||`${location.lat}, ${location.lng}`}</p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={share}><Send/>Share rider link</Button>
        <Button asChild variant="outline"><a href={url} target="_blank" rel="noreferrer">Open Google Maps</a></Button>
      </div>
    </> : <Button disabled={pending||!canDispatch} onClick={()=>start(async()=>{
      setMessage("");
      try{
        const result=await dispatchSale(id);
        if(result.location)setLocation(result.location);else setMessage(result.error??"Dispatch failed.");
      }catch{setMessage("Could not confirm dispatch.");}
    })}>{pending?"Preparing…":"Dispatch and get directions"}</Button>}
    {!location&&!canDispatch&&<p className="text-sm text-muted-foreground">Dispatch requires a fully paid sale with a delivery address.</p>}
    {message&&<p role="status" className="text-sm text-muted-foreground">{message}</p>}
  </section>;
}
