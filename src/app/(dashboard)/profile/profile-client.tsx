"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CircleUserRound, ContactRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ImageField } from "@/components/ui/image-field";
import { FormSection } from "@/components/ui/form-section";
import { PhoneInput } from "@/components/ui/phone-input";
import { Field,Header } from "../inventory/_ledger/ui";
import { removeProfileImage, saveOperator, saveProfileImage } from "./image-actions";

export default function ProfileClient({profile,photo,uploadsEnabled,seller=false}:{
  profile:{name:string;email:string;phone:string;title:string}|null;photo:string|null;uploadsEnabled:boolean;seller?:boolean;
}){
  const [pending,setPending]=useState(false);
  const [message,setMessage]=useState("");
  const [preview,setPreview]=useState<string|null>(null);
  const [imageKey,setImageKey]=useState(0);
  const router=useRouter();

  async function run(task:()=>Promise<string|null>,success:string){
    setPending(true);setMessage("");
    try{const error=await task();setMessage(error??success);if(!error)router.refresh();}
    catch{setMessage("Could not confirm the change.");}
    finally{setPending(false);}
  }
  return <section className="max-w-6xl space-y-6">
    {!seller&&<Header title="My Profile" description="Your account name is printed on new sales invoices. Update your position and phone here."/>}
    <div className="grid min-w-0 items-start gap-5 md:grid-cols-[minmax(0,1fr)_minmax(17rem,0.65fr)]">
      <FormSection title="Personal details" icon={ContactRound}>
        <form className="space-y-4" onSubmit={event=>{
          event.preventDefault();const form=new FormData(event.currentTarget);void run(()=>saveOperator(form),"Profile saved.");
        }}>
          <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name"><Input name="name" readOnly={!seller} required maxLength={160} placeholder="Full name" defaultValue={profile?.name}/></Field>
            {!seller&&<Field label="Position"><Input name="title" maxLength={100} placeholder="e.g. Sales officer" defaultValue={profile?.title}/></Field>}
            <Field label="Email"><Input name="email" readOnly type="email" maxLength={160} placeholder="name@example.com" defaultValue={profile?.email}/></Field>
            <Field label="Phone"><PhoneInput name="phone" maxLength={30} placeholder="+92 300 1234567" defaultValue={profile?.phone}/></Field>
          </fieldset>
          <Button disabled={pending}>Save profile</Button>
        </form>
      </FormSection>
      <FormSection title="Profile photo" icon={CircleUserRound}>
        <form className="space-y-4" onSubmit={event=>{
          event.preventDefault();const form=new FormData(event.currentTarget);
          void run(async()=>{
            const result=await saveProfileImage(form);
            if("error" in result)return result.error??"Could not upload the photo.";
            setImageKey(value=>value+1);setPreview(null);return null;
          },"Photo updated.");
        }}>
          <div className="text-center"><p className="font-semibold">{profile?.name??"My Profile"}</p>
            {profile?.title&&<p className="text-sm text-muted-foreground">{profile.title}</p>}</div>
          <ImageField key={imageKey} name="image" label="Profile photo" variant="avatar" stored={photo} fallback="/img/avatar/default.jpg"
            accept="image/jpeg,image/png,image/webp" maxBytes={4*1024*1024} disabled={pending||!uploadsEnabled} onPreviewChange={setPreview}
            hint="JPEG, PNG or WebP up to 4 MB."/>
          {!uploadsEnabled&&<p className="text-xs text-muted-foreground">Configure ImageKit to upload a photo.</p>}
          <div className="flex flex-wrap gap-2">
            <Button disabled={pending||!uploadsEnabled||!preview}>Upload photo</Button>
            {photo&&<Button variant="ghost" type="button" disabled={pending} onClick={()=>run(async()=>{
              const error=await removeProfileImage();
              if(!error){setImageKey(value=>value+1);setPreview(null);}
              return error;
            },"Photo removed.")}>Remove photo</Button>}
          </div>
        </form>
      </FormSection>
    </div>
    {message&&<p role="status" className="text-sm text-muted-foreground">{message}</p>}
  </section>;
}
