"use client";
import Image from "next/image";
import { useEffect,useState,useTransition } from "react";
import { Copy,MapPin,ImagePlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { saveCustomerProfileExtras } from "../../account-actions";

export function CustomerAddress({address,location}:{address:string;location:string}) {
  return <><p className="mt-1 break-words">{address||"—"}</p>
    <div className="mt-2 flex flex-wrap gap-2">
      {address&&<Button size="sm" variant="outline" onClick={()=>navigator.clipboard.writeText(address).then(()=>toast.success("Address copied.")).catch(()=>toast.error("Select the address to copy it."))}><Copy/>Copy address</Button>}
      {location&&<Button size="sm" variant="outline" asChild><a href={location} target="_blank" rel="noreferrer"><MapPin/>Open Google Maps</a></Button>}
    </div></>;
}

export function ProfileExtras({id,notes,avatar,imageEnabled,uploadConfigured,readOnly}:{id:string;notes:string;avatar:string;imageEnabled:boolean;uploadConfigured:boolean;readOnly:boolean}) {
  const [image,setImage]=useState<{file:File;url:string}|null>(null);
  const [remove,setRemove]=useState(false);
  useEffect(()=>()=>{if(image)URL.revokeObjectURL(image.url);},[image]);
  const [pending,start]=useTransition();
  const router=useRouter();
  return <form className="space-y-3 rounded-xl border bg-card p-4" onSubmit={event=>{
    event.preventDefault();
    const values=new FormData(event.currentTarget);
    start(async()=>{
      if(image)values.set("image",image.file);
      if(remove)values.set("remove","yes");
      try{
        const error=await saveCustomerProfileExtras(id,values);
        if(error)toast.error(error);else{setImage(null);setRemove(false);toast.success("Profile details saved.");router.refresh();}
      }catch{toast.error("Could not save profile details.");}
    });
  }}>
    <h2 className="font-semibold">Additional information</h2>
    <label className="grid gap-2 text-sm">Internal notes<Textarea name="notes" defaultValue={notes} maxLength={2000} readOnly={readOnly} rows={3}/></label>
    {!readOnly&&<div className="flex flex-wrap items-center gap-2">
      {imageEnabled&&<>{uploadConfigured&&<label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border bg-background px-3 py-2 text-sm font-medium hover:bg-muted focus-within:ring-2 focus-within:ring-ring">
        <ImagePlus size={16}/>Choose logo or profile image
        <input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" onChange={event=>{
          const file=event.target.files?.[0];if(!file)return;
          if(file.size>4*1024*1024||!["image/png","image/jpeg","image/webp"].includes(file.type)){toast.error("Choose a PNG, JPEG or WebP image up to 4 MB.");return;}
          setRemove(false);setImage({file,url:URL.createObjectURL(file)});event.target.value="";
        }}/>
      </label>}{!uploadConfigured&&<p className="text-sm text-muted-foreground">Configure ImageKit to upload profile images.</p>}{image&&<Image className="size-10 rounded-md object-cover" unoptimized width={40} height={40} src={image.url} alt="New profile image preview"/>}
      {(image||(!remove&&avatar))&&<Button variant="outline" type="button" onClick={()=>{setImage(null);setRemove(true);}}>Remove image</Button>}</>}
      <Button type="submit" className="sm:ml-auto" disabled={pending}>Save profile details</Button>
    </div>}
  </form>;
}
