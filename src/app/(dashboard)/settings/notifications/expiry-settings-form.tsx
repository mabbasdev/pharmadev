"use client";
import { useState,useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { saveExpiryPreferences } from "./actions";

export function ExpirySettingsForm({enabled,recipient,lead,allowed,configured}:{enabled:boolean;recipient:string;lead:number;allowed:boolean;configured:boolean}) {
  const [email,setEmail]=useState(enabled&&allowed);
  const [pending,start]=useTransition();
  const [message,setMessage]=useState("");
  return <form className="space-y-4 rounded-xl border bg-card p-5" onSubmit={event=>{
    event.preventDefault();
    const data=new FormData(event.currentTarget);
    start(async()=>{
      try{const error=await saveExpiryPreferences({enabled:email,recipient:String(data.get("recipient")),lead:Number(data.get("lead"))});
        setMessage(error??"Alert settings saved.");}
      catch{setMessage("Could not save alert settings.");}
    });
  }}>
    <div className="flex justify-between gap-3"><div><label htmlFor="expiry-email" className="font-semibold">Expiry email digest</label>
      <p className="text-xs text-muted-foreground">Receive a digest when tracked lots are expired or approaching expiry.</p></div>
      <Switch id="expiry-email" checked={email} disabled={pending||!allowed} onCheckedChange={setEmail}/></div>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="grid gap-2 text-sm">Recipient email<Input name="recipient" type="email" defaultValue={recipient} required={email}/></label>
      <label className="grid gap-2 text-sm">Lead time in days<Input name="lead" type="number" defaultValue={lead} min={1} max={180} required/></label>
    </div>
    {!allowed&&<p className="text-sm text-muted-foreground">Email delivery is disabled in Super Admin.</p>}
    {!configured&&<p className="text-sm text-muted-foreground">Email delivery requires SMTP and a scheduled expiry-email job.</p>}
    <Button type="submit" disabled={pending}>Save settings</Button>
    {message&&<p role="status" className="text-sm">{message}</p>}
  </form>;
}
