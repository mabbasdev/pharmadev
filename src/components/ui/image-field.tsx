"use client";

import { useEffect,useId,useRef,useState } from "react";
import Image from "next/image";
import { ImagePlus, Upload, X } from "lucide-react";
import { Button } from "./button";
import { Checkbox } from "./checkbox";
import { cn } from "@/lib/utils";

export function ImageField({name,label,hint,stored,fallback,accept,maxBytes,disabled,removeName,onPreviewChange,removeDisabled=disabled,variant="document"}:{
  name:string;label:string;hint:string;stored?:string|null;fallback?:string;accept:string;maxBytes:number;disabled?:boolean;removeName?:string;removeDisabled?:boolean;
  onPreviewChange?:(source:string|null)=>void;variant?:"logo"|"avatar"|"document";
}){
  const id=useId(),input=useRef<HTMLInputElement>(null);
  const [draft,setDraft]=useState<{url:string;name:string}|null>(null);
  const [remove,setRemove]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>()=>{if(draft)URL.revokeObjectURL(draft.url);},[draft]);

  function clear(){
    if(input.current)input.current.value="";
    setDraft(null);setError("");onPreviewChange?.(null);
  }
  const source=draft?.url??(!remove?stored:null)??fallback;
  return <div className="min-w-0 space-y-2">
    <p className="text-sm font-medium">{label}</p>
    <div className={cn("flex items-center justify-center overflow-hidden rounded-xl border bg-background",
      variant==="avatar"?"mx-auto size-32 rounded-full":variant==="logo"?"aspect-[5/2] min-h-24":"aspect-[2/1] min-h-24",
      !source&&"border-dashed text-muted-foreground")}>
      {source?<Image src={source} alt={`${label} preview`} width={380} height={190} unoptimized
        className={cn("size-full",variant==="avatar"?"object-cover":"object-contain p-3")}/>:<ImagePlus className="size-7" aria-hidden/>}
    </div>
    <input ref={input} id={id} className="sr-only" name={name} type="file" tabIndex={-1} accept={accept} disabled={disabled}
      aria-label={label} aria-describedby={`${id}-help`} onChange={event=>{
        const file=event.currentTarget.files?.[0];
        if(!file)return;
        if(!accept.split(",").includes(file.type)||file.size>maxBytes||!file.size){
          clear();setError(`Choose a supported image within the size limit. ${hint}`);return;
        }
        const url=URL.createObjectURL(file);
        setDraft({url,name:file.name});setRemove(false);setError("");onPreviewChange?.(url);
      }}/>
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={()=>input.current?.click()} aria-label={`Choose ${label.toLowerCase()}`}><Upload/>{stored||draft?"Replace image":"Choose image"}</Button>
      {draft&&<Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={clear} aria-label={`Clear selected ${label.toLowerCase()}`}><X/> Clear</Button>}
      {stored&&!draft&&removeName&&<div className="flex items-center gap-2 text-sm">
        <Checkbox id={`${id}-remove`} name={removeName} checked={remove} disabled={removeDisabled} onCheckedChange={value=>{
          const checked=value===true;setRemove(checked);onPreviewChange?.(checked?"":null);
        }}/>
        <label htmlFor={`${id}-remove`}>Remove saved image</label>
      </div>}
    </div>
    {variant==="document"&&stored&&!draft&&!remove&&<a href={stored} target="_blank" rel="noreferrer" className="text-xs font-medium text-primary underline-offset-4 hover:underline">View full image</a>}
    {draft&&<p className="break-all text-xs text-muted-foreground">{draft.name}</p>}
    <p id={`${id}-help`} className="text-xs text-muted-foreground">{hint}</p>
    {error&&<p className="text-sm text-destructive" role="alert">{error}</p>}
  </div>;
}
