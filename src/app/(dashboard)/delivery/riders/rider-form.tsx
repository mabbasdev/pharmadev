"use client";

import { useRouter } from "next/navigation";
import { useRef,useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field,panelStyle } from "../../inventory/_ledger/ui";
import { saveRider,setRiderShare } from "../actions";
import type { Rider } from "@/lib/inventory/delivery-directory";

const fields=[
  ["name","Full name","text",160],["phone","Phone","tel",80],["email","Email","email",160],
  ["address","Address","text",350],["cnic","CNIC number","text",20],["license_number","Driving license number","text",100],
  ["license_expires_on","License expiry","date",10],["vehicle","Vehicle and plate number","text",120],
  ["emergency_contact","Emergency contact","text",120],
] as const;
const imageFields=[
  ["photo","Profile image"],["cnic-front","CNIC front"],["cnic-back","CNIC back"],
  ["license-front","License front"],["license-back","License back"],
] as const;

export function RiderForm({rider}:{rider?:Rider}){
  const router=useRouter();
  const [pending,setPending]=useState(false);
  const [message,setMessage]=useState("");
  const input=useRef<HTMLFormElement>(null);
  return <form ref={input} className={panelStyle} onSubmit={async event=>{
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    setPending(true);setMessage("");
    try{
      const result=await saveRider(rider?.id??null,form);
      if(result.error)setMessage(result.error);
      else if(result.id&&!rider)router.push(`/delivery/riders/${result.id}`);
      else{
        input.current?.querySelectorAll<HTMLInputElement>('input[type="file"],input[name^="remove-"]').forEach(field=>{
          if(field.type==="file")field.value="";else field.checked=false;
        });
        setMessage("Rider profile saved.");router.refresh();
      }
    }catch{setMessage("Could not save the rider profile.");}
    finally{setPending(false);}
  }}>
    <input type="hidden" name="version" value={rider?.version??""}/>
    <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
      {fields.map(([key,label,type,max])=><Field key={key} label={label}>
        <Input name={key} type={type} required={key==="name"||key==="phone"} maxLength={max} defaultValue={rider?.[key]??""}/>
      </Field>)}
      <div className="space-y-2 self-center text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" name="active" defaultChecked={rider?.active??true}/> Available for assignments</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="verified" defaultChecked={rider?.verified??false}/> Verified by the workspace</label>
      </div>
    </fieldset>
    <fieldset disabled={pending} className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
      <legend className="text-sm font-semibold">Profile and identity images</legend>
      <p className="text-sm text-muted-foreground sm:col-span-2">JPEG, PNG or WebP up to 4 MB each. Identity images are available only from the workspace and excluded from shared profiles.</p>
      {imageFields.map(([slot,label])=><div key={slot} className="space-y-2">
        <Field label={label}><Input type="file" name={slot} accept="image/png,image/jpeg,image/webp"/></Field>
        {rider?.images.includes(slot)&&<div className="flex flex-wrap gap-3 text-sm">
          <a className="text-primary underline" href={`/delivery/riders/${rider.id}/image/${slot}`} target="_blank" rel="noreferrer">View {label.toLowerCase()}</a>
          <label className="flex items-center gap-1"><input type="checkbox" name={`remove-${slot}`}/> Remove</label>
        </div>}
      </div>)}
    </fieldset>
    <Button disabled={pending}>{pending?"Saving…":"Save rider"}</Button>
    {message&&<p role="status" className="text-sm">{message}</p>}
  </form>;
}

export function RiderShare({id,existing,active}:{id:string;existing:boolean;active:boolean}){
  const [url,setUrl]=useState("");
  const [message,setMessage]=useState("");
  const [pending,setPending]=useState(false);
  const router=useRouter();
  async function update(enable:boolean){
    setPending(true);setMessage("");
    try{
      const result=await setRiderShare(id,enable);
      if(result.error)setMessage(result.error);
      else{setUrl(result.url??"");setMessage(enable?"Link created. The previous link is revoked.":"Link revoked.");router.refresh();}
    }catch{setMessage("Could not update the link.");}
    finally{setPending(false);}
  }
  return <section className={panelStyle}>
    <h2 className="font-semibold">Read-only profile link</h2>
    <p className="text-sm text-muted-foreground">Shares the rider’s name, vehicle, and verification status for 30 days.</p>
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" disabled={pending||!active} onClick={()=>update(true)}>{existing?"Replace link":"Create link"}</Button>
      {(existing||url)&&<Button type="button" variant="outline" disabled={pending} onClick={()=>update(false)}>Revoke link</Button>}
    </div>
    {url&&<div className="flex gap-2"><Input aria-label="Rider profile share link" value={url} readOnly onFocus={event=>event.target.select()}/>
      <Button type="button" variant="outline" onClick={async()=>{try{await navigator.clipboard.writeText(url);setMessage("Link copied.");}catch{setMessage("Select and copy the link from the field.");}}}>Copy</Button></div>}
    {message&&<p role="status" className="text-sm">{message}</p>}
  </section>;
}
