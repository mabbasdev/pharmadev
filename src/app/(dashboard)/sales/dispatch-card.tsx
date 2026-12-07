"use client";

import { useState,useTransition } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Clipboard,MapPin,Printer,Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { mapsDirections,type DeliveryLocation } from "@/lib/inventory/delivery";
import { dispatchSale } from "./sales-actions";

export function DispatchCard({id,location:initial,canDispatch}:{id:string;location:DeliveryLocation|null;canDispatch:boolean}) {
  const router=useRouter();
  const [location,setLocation]=useState(initial);
  const [pending,start]=useTransition();
  const [message,setMessage]=useState("");
  const url=location?mapsDirections(location):"";
  const address=location?(location.address||`${location.lat}, ${location.lng}`):"";
  async function copyAddress(){
    try{await navigator.clipboard.writeText(address);toast.success("Delivery address copied.");}
    catch{toast.error("Could not copy the address.");}
  }
  function printAddress(){
    const page=window.open("","_blank","width=540,height=420");
    if(!page){toast.error("Allow pop-ups to print the address.");return;}
    page.opener=null;
    page.document.title="Delivery address";
    page.document.body.style.cssText="font:18px system-ui;padding:24px;white-space:pre-wrap";
    page.document.body.textContent="DELIVERY ADDRESS\n\n"+address;
    page.print();
  }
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
        <Button variant="outline" onClick={copyAddress}><Clipboard/>Copy address</Button>
        <Button variant="outline" onClick={printAddress}><Printer/>Print address</Button>
        <Button asChild variant="outline"><a href={url} target="_blank" rel="noreferrer">Open Google Maps</a></Button>
      </div>
    </> : null}
    {canDispatch&&<Button disabled={pending} onClick={()=>start(async()=>{
      setMessage("");
      try{
        const result=await dispatchSale(id);
        if(result.location){setLocation(result.location);router.refresh();}else{const error=result.error??"Dispatch failed.";setMessage(error);toast.error(error);}
      }catch{setMessage("Could not confirm dispatch.");}
    })}>{pending?"Preparing…":location?"Dispatch again":"Dispatch and get directions"}</Button>}
    {!location&&!canDispatch&&<p className="text-sm text-muted-foreground">Dispatch is available for active shipments with a saved delivery location.</p>}
    {message&&<p role="status" className="text-sm text-muted-foreground">{message}</p>}
  </section>;
}
