"use client";
import { useRouter } from "next/navigation";
import { expiryLevels } from "@/lib/inventory/expiry";
import { CatalogSelect } from "../medicines/catalog-fields";

export function ExpiryFilter({status}:{status:string}){
  const router=useRouter();
  return <div className="max-w-xs"><CatalogSelect label="Expiry status" value={status}
    onChange={value=>router.push(value==="all"?"/inventory/expiry":`/inventory/expiry?status=${value}`)}
    items={[{value:"all",label:"All expiry statuses"},...Object.entries(expiryLevels).map(([value,item])=>({value,label:item.label}))]}/></div>;
}
