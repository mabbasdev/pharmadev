"use client";
import { useRef,useState,useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus,Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CatalogSelect } from "../../../../inventory/medicines/catalog-fields";
import { Field,panelStyle } from "../../../../inventory/_ledger/ui";
import { reviseSale } from "../../../open-sale-actions";

export type RevisionLine={medicineId:string;quantity:number;discount?:number;taxRate?:number};
export function RevisionForm({id,balance,items,discount,taxRate,medicines}:{id:string;balance:string;items:RevisionLine[];discount:number;taxRate:number;medicines:{id:string;label:string}[]}) {
  const [lines,setLines]=useState(items.map((line,index)=>({...line,key:index})));
  const counter=useRef(items.length),request=useRef<{replacement:string;credit:string}|null>(null);
  const [pending,start]=useTransition();
  const router=useRouter();
  return <form className={panelStyle} onSubmit={event=>{
    event.preventDefault();
    const data=new FormData(event.currentTarget);
    request.current??={replacement:crypto.randomUUID(),credit:crypto.randomUUID()};
    const revised=lines.map(line=>({medicineId:line.medicineId,quantity:data.get(`quantity-${line.key}`),discount:data.get(`discount-${line.key}`),taxRate:data.get(`tax-${line.key}`)||data.get("tax")}));
    start(async()=>{
      try{
        const result=await reviseSale({id,balance,...request.current,items:revised,reason:data.get("reason"),taxRate:data.get("tax"),discount:data.get("sale-discount")});
        if(result.id){toast.success("Replacement invoice issued.");router.replace(`/sales/all/${result.id}`);}
        else toast.error(result.error);
      }catch{toast.error("Could not revise the sale. Try again.");}
    });
  }}>
    <h2 className="font-semibold">Medicines and quantities</h2>
    {lines.map(line=><div key={line.key} className="grid items-end gap-3 rounded-xl border bg-background p-3 sm:grid-cols-2 xl:grid-cols-[minmax(12rem,1fr)_7rem_7rem_7rem_auto]">
      <Field label="Medicine"><CatalogSelect label="Medicine" value={line.medicineId||"none"} items={[{value:"none",label:"Choose medicine"},...medicines.map(item=>({value:item.id,label:item.label}))]}
        onChange={value=>setLines(current=>current.map(row=>row.key===line.key?{...row,medicineId:value==="none"?"":value}:row))}/></Field>
      <Field label="Quantity"><Input name={`quantity-${line.key}`} type="number" min={1} max={1000000} defaultValue={line.quantity} required/></Field>
      <Field label="Item discount %"><Input name={`discount-${line.key}`} type="number" defaultValue={line.discount??0} min={0} max={100} step="0.001" required/></Field>
      <Field label="Item tax %"><Input name={`tax-${line.key}`} type="number" defaultValue={line.taxRate} min={0} max={100} step="0.001" placeholder="Default tax rate"/></Field>
      <Button type="button" variant="outline" aria-label="Remove medicine" onClick={()=>setLines(current=>current.filter(row=>row.key!==line.key))}><Trash2/></Button>
    </div>)}
    <Button type="button" variant="outline" disabled={lines.length>=100} onClick={()=>{const key=counter.current++;setLines(current=>[...current,{key,medicineId:"",quantity:1}]);}}><Plus/>Add medicine</Button>
    <div className="grid grid-cols-2 gap-3">
      <Field label="Default tax %"><Input name="tax" type="number" min={0} max={100} step="0.001" defaultValue={taxRate} required/></Field>
      <Field label="Order discount %"><Input name="sale-discount" type="number" min={0} max={100} step="0.001" defaultValue={discount} required/></Field>
    </div>
    <Field label="Revision reason"><Textarea name="reason" required minLength={3} maxLength={500}/></Field>
    <p className="text-sm text-muted-foreground">The original invoice stays in history. Current lot prices and stock apply to the replacement.</p>
    <Button disabled={pending||!lines.length||lines.some(line=>!line.medicineId)}>{pending?"Issuing replacement…":"Issue replacement invoice"}</Button>
  </form>;
}
