"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { CircleUserRound, ContactRound, Mail, UserRound } from "lucide-react";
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
  const [feedback,setFeedback]=useState<{text:string;error:boolean}|null>(null);
  const [preview,setPreview]=useState<string|null>(null);
  const [imageKey,setImageKey]=useState(0);
  const router=useRouter();

  async function run(task:()=>Promise<string|null>,success:string){
    setPending(true);setFeedback(null);
    try{const error=await task();setFeedback({text:error??success,error:!!error});if(!error)router.refresh();}
    catch{setFeedback({text:"Could not confirm the change.",error:true});}
    finally{setPending(false);}
  }
  return <section className="max-w-6xl space-y-6">
    {!seller&&<Header title="My Profile" description="Manage your account details and profile photo."/>}
    <section className="flex min-w-0 flex-wrap items-center gap-4 rounded-2xl border bg-gradient-to-br from-primary/10 via-card to-card p-4 sm:p-6">
      {photo?<Image unoptimized width={64} height={64} className="size-16 shrink-0 rounded-2xl border object-cover" src={photo} alt=""/>
        :<span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-primary/15 text-primary"><UserRound aria-hidden className="size-7"/></span>}
      <div className="min-w-0">
        <p className="break-words text-xl font-semibold">{profile?.name||"My profile"}</p>
        {profile?.title&&<p className="text-sm text-muted-foreground">{profile.title}</p>}
        {profile?.email&&<p className="mt-1 flex items-start gap-2 text-sm text-muted-foreground"><Mail aria-hidden className="mt-0.5 size-4 shrink-0"/><span className="break-all">{profile.email}</span></p>}
      </div>
    </section>
    <div className="grid min-w-0 items-start gap-5 md:grid-cols-[minmax(0,1fr)_minmax(17rem,0.65fr)]">
      <FormSection title="Personal details" description="Your account name appears on newly issued sales invoices." icon={ContactRound}>
        <form className="space-y-4" onSubmit={event=>{
          event.preventDefault();const form=new FormData(event.currentTarget);void run(()=>saveOperator(form),"Profile saved.");
        }}>
          <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name"><Input name="name" readOnly={!seller} required maxLength={160} placeholder="Full name" defaultValue={profile?.name}/></Field>
            {!seller&&<Field label="Position"><Input name="title" maxLength={100} placeholder="e.g. Sales officer" defaultValue={profile?.title}/></Field>}
            <Field label="Sign-in email"><Input name="email" className="bg-muted/40" readOnly type="email" maxLength={160} placeholder="name@example.com" defaultValue={profile?.email}/></Field>
            <Field label="Phone"><PhoneInput name="phone" maxLength={30} placeholder="+92 300 1234567" defaultValue={profile?.phone}/></Field>
          </fieldset>
          <div className="flex justify-end border-t pt-4"><Button disabled={pending}>{pending?"Saving…":"Save profile"}</Button></div>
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
    {feedback&&<p role={feedback.error?"alert":"status"} className={`rounded-lg border bg-card p-3 text-sm ${feedback.error?"text-destructive":"text-success"}`}>{feedback.text}</p>}
  </section>;
}
