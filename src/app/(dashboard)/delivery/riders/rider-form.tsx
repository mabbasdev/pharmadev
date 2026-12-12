"use client";

import { exceedsUploadBudget, uploadBudgetHint } from "@/lib/media/upload-budget";
import { useRouter } from "next/navigation";
import { useId,useState } from "react";
import { ContactRound, FileCheck2, IdCard, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { FormSection } from "@/components/ui/form-section";
import { ImageField } from "@/components/ui/image-field";
import { PhoneInput } from "@/components/ui/phone-input";
import { ReportDatePicker } from "@/components/ui/report-date-picker";
import { Field,panelStyle } from "../../inventory/_ledger/ui";
import { saveRider,setRiderShare } from "../actions";
import type { Rider,RiderImageSlot } from "@/lib/inventory/delivery-directory";

const imageFields=[
  ["cnic-front","CNIC front"],["cnic-back","CNIC back"],
  ["license-front","License front"],["license-back","License back"],
] as const;
const accept="image/jpeg,image/png,image/webp";
const imageLimit=4*1024*1024;

export function RiderForm({rider}:{rider?:Rider}){
  const router=useRouter();
  const [pending,setPending]=useState(false);
  const [message,setMessage]=useState("");
  const [name,setName]=useState(rider?.name??"");
  const [active,setActive]=useState(rider?.active??true);
  const [verified,setVerified]=useState(rider?.verified??false);
  const dateId=useId(),activeId=useId(),verifiedId=useId();
  function storedImage(slot:RiderImageSlot){
    return rider?.images.includes(slot)?`/delivery/riders/${rider.id}/image/${slot}?v=${encodeURIComponent(rider.version)}`:null;
  }
  return <form className="min-w-0 space-y-5" onSubmit={async event=>{
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    if(exceedsUploadBudget(form)){setMessage(uploadBudgetHint);return;}
    setPending(true);setMessage("");
    try{
      const result=await saveRider(rider?.id??null,form);
      if(result.error)setMessage(result.error);
      else if(result.id&&!rider)router.push(`/delivery/riders/${result.id}`);
      else{setMessage("Rider profile saved.");router.refresh();}
    }catch{setMessage("Could not save the rider profile.");}
    finally{setPending(false);}
  }}>
    <input type="hidden" name="version" value={rider?.version??""}/>
    <fieldset disabled={pending} className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(15rem,1fr)]">
      <div className="grid gap-5">
        <FormSection title="Contact details" icon={ContactRound}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name"><Input name="name" required maxLength={160} placeholder="e.g. Ali Khan" value={name} onChange={event=>setName(event.target.value)}/></Field>
            <Field label="Phone"><PhoneInput name="phone" required maxLength={30} placeholder="0300 1234567" defaultValue={rider?.phone}/></Field>
            <Field label="Email"><Input name="email" type="email" maxLength={160} placeholder="rider@example.com" defaultValue={rider?.email}/></Field>
            <Field label="Emergency phone"><PhoneInput name="emergency_contact" maxLength={30} placeholder="0312 3456789" defaultValue={rider?.emergency_contact}/></Field>
            <div className="sm:col-span-2"><Field label="Address"><Input name="address" maxLength={350} placeholder="Street, area, and city" defaultValue={rider?.address}/></Field></div>
          </div>
        </FormSection>
        <FormSection title="Identification and vehicle" icon={IdCard}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="CNIC number"><Input name="cnic" inputMode="numeric" maxLength={15} placeholder="12345-1234567-1" defaultValue={rider?.cnic}
              pattern={String.raw`[0-9]{5}-?[0-9]{7}-?[0-9]`} onInput={event=>{
                const field=event.currentTarget;field.value=field.value.replace(/[^0-9-]/g,"");
              }}/></Field>
            <Field label="Driving license number"><Input name="license_number" maxLength={100} placeholder="e.g. ICT-123456" defaultValue={rider?.license_number}/></Field>
            <div className="grid gap-2"><label className="text-sm font-medium" htmlFor={dateId}>License expiry</label>
              <ReportDatePicker id={dateId} name="license_expires_on" label="License expiry" initial={rider?.license_expires_on??""} optional/></div>
            <Field label="Vehicle and plate number"><Input name="vehicle" maxLength={120} placeholder="e.g. Motorcycle · ABC-123" defaultValue={rider?.vehicle}/></Field>
          </div>
        </FormSection>
      </div>
      <FormSection title="Rider profile" icon={UserRound}>
        <div className="rounded-xl border border-border bg-primary/5 px-3 py-4 text-center">
          <p className="break-words text-lg font-semibold">{name.trim()||"New rider"}</p>
          <div className="mt-2 flex flex-wrap justify-center gap-2 text-xs font-medium">
            <span className={active?"rounded-full bg-primary/10 px-2.5 py-1 text-primary":"rounded-full bg-muted px-2.5 py-1 text-muted-foreground"}>{active?"Available":"Inactive"}</span>
            <span className="rounded-full border border-border px-2.5 py-1">{verified?"Verified":"Unverified"}</span>
          </div>
        </div>
        <ImageField key={rider?.version??"new"} name="photo" label="Profile image" variant="avatar" stored={storedImage("photo")}
          accept={accept} maxBytes={imageLimit} disabled={pending} removeName="remove-photo" hint={uploadBudgetHint}/>
        <div className="grid gap-2 border-t border-border pt-4 text-sm">
          <div className="flex items-center gap-2"><Checkbox id={activeId} checked={active} name="active" disabled={pending} onCheckedChange={value=>setActive(value===true)}/>
            <label htmlFor={activeId}>Available for assignments</label></div>
          <div className="flex items-center gap-2"><Checkbox id={verifiedId} checked={verified} name="verified" disabled={pending} onCheckedChange={value=>setVerified(value===true)}/>
            <label htmlFor={verifiedId}>Verified by the workspace</label></div>
        </div>
      </FormSection>
      <FormSection title="Identity documents" icon={FileCheck2} className="lg:col-span-2" description={`Visible in the workspace and excluded from shared profiles. ${uploadBudgetHint}`}>
        <div className="grid gap-4 sm:grid-cols-2">
          {imageFields.map(([slot,label])=><div key={`${slot}-${rider?.version??"new"}`} className="min-w-0 rounded-xl border border-border p-3">
            <ImageField name={slot} label={label} stored={storedImage(slot)} accept={accept} maxBytes={imageLimit}
              disabled={pending} removeName={`remove-${slot}`} hint="JPEG, PNG or WebP up to 4 MB."/>
          </div>)}
        </div>
      </FormSection>
    </fieldset>
    <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
      <Button disabled={pending}>{pending?"Saving…":"Save rider"}</Button>
      {message&&<p role="status" className="text-sm text-muted-foreground">{message}</p>}
    </div>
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
