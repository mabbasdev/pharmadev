"use client";
import { useEffect,useState } from "react";
import { useRouter } from "next/navigation";
import { SearchInput } from "@/components/ui/search-input";
import { CatalogSelect } from "../inventory/medicines/catalog-fields";

export function ReviewFilters({path,q,status,query,statuses,sellers=[],embedded=false}:{path:string;q:string;status:string;query:string;statuses:string[];embedded?:boolean;sellers?:{id:string;name:string}[]}){
  const [input,setInput]=useState(q);
  const router=useRouter();
  useEffect(()=>{
    if(input.trim()===q)return;
    const timer=setTimeout(()=>{
      const params=new URLSearchParams(query);
      if(input.trim())params.set("q",input.trim());else params.delete("q");
      params.delete("page");
      router.replace(`${path}?${params}`,{scroll:false});
    },250);
    return ()=>clearTimeout(timer);
  },[input,q,path,query,router]);
  return <div className={`grid min-w-0 gap-3 sm:grid-cols-[minmax(8rem,1fr)_auto_auto] ${embedded?"flex-1":"rounded-xl border bg-card p-3"}`}>
    <SearchInput aria-label="Search returns" placeholder="Search by reference, name, or reason" value={input} maxLength={160} onChange={event=>setInput(event.target.value)}/>
    <CatalogSelect label="Filter return status" value={status||"all"} items={[{value:"all",label:"All statuses"},...statuses.map(value=>({value,label:value}))]}
      onChange={value=>{
        const params=new URLSearchParams(query);
        params.delete("page");
        if(value==="all")params.delete("status");else params.set("status",value);
        router.replace(`${path}?${params}`,{scroll:false});
      }}/>
    {sellers.length>0&&<CatalogSelect label="Seller" value={new URLSearchParams(query).get("seller")||"all"}
      items={[{value:"all",label:"All sellers"},...sellers.map(s=>({value:s.id,label:s.name}))]}
      onChange={value=>{const params=new URLSearchParams(query);params.delete("page");
        if(value==="all")params.delete("seller");else params.set("seller",value);router.replace(`${path}?${params}`,{scroll:false});}}/>}
  </div>;
}
