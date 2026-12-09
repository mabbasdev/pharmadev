"use client";

import Image from "next/image";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Header, panelStyle } from "../inventory/_ledger/ui";
import { removeProfileImage, saveOperator, saveProfileImage } from "./image-actions";

export default function ProfileClient({profile,photo,uploadsEnabled}:{
  profile:{name:string;email:string;phone:string;title:string}|null; photo:string|null; uploadsEnabled:boolean;
}){
  const [pending,setPending]=useState(false);
  const [message,setMessage]=useState("");
  const router=useRouter();
  async function run(task:()=>Promise<string|null>,success:string){
    setPending(true);setMessage("");
    try{const error=await task();setMessage(error??success);if(!error)router.refresh();}
    catch{setMessage("Could not confirm the change.");}
    finally{setPending(false);}
  }
  return <main className="max-w-3xl space-y-5">
    <Header title="My Profile" description="Set your contact details and the name used on new sales invoices on this browser."/>
    <form className={panelStyle} onSubmit={event=>{
      event.preventDefault();const form=new FormData(event.currentTarget);void run(()=>saveOperator(form),"Profile saved.");
    }}>
      <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name"><Input name="name" required maxLength={160} defaultValue={profile?.name}/></Field>
        <Field label="Position"><Input name="title" maxLength={100} defaultValue={profile?.title}/></Field>
        <Field label="Email"><Input name="email" type="email" maxLength={160} defaultValue={profile?.email}/></Field>
        <Field label="Phone"><Input name="phone" type="tel" maxLength={80} defaultValue={profile?.phone}/></Field>
      </fieldset>
      <Button disabled={pending}>Save profile</Button>
    </form>
    <form className={panelStyle} onSubmit={event=>{
      event.preventDefault();const form=new FormData(event.currentTarget);
      void run(async()=>("error" in (await saveProfileImage(form)) ? "Could not save the photo. Use a JPEG, PNG or WebP up to 4 MB." : null),"Photo updated.");
    }}>
      <Image src={photo??"/img/avatar/default.jpg"} alt="Profile photo" width={72} height={72} unoptimized className="size-[72px] rounded-full object-cover"/>
      <Field label="Profile photo" hint="JPEG, PNG or WebP, up to 4 MB."><Input type="file" name="image" accept="image/jpeg,image/png,image/webp" required disabled={pending||!uploadsEnabled}/></Field>
      {!uploadsEnabled&&<p className="text-sm text-muted-foreground">Configure ImageKit to upload a photo.</p>}
      <div className="flex flex-wrap gap-2">
        <Button disabled={pending||!uploadsEnabled}>Upload photo</Button>
        {photo&&<Button variant="outline" type="button" disabled={pending} onClick={()=>run(removeProfileImage,"Photo removed.")}>Remove photo</Button>}
      </div>
    </form>
    {message&&<p role="status" className="text-sm">{message}</p>}
  </main>;
}
