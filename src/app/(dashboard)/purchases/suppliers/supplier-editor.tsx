"use client";
import { useRouter } from "next/navigation";
import { useState,useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addPurchaseSupplier } from "../actions";

export function SupplierEditor(){
  const router=useRouter(),[pending,start]=useTransition(),[message,setMessage]=useState("");
  return <form className="space-y-2 rounded-xl border bg-card p-4" onSubmit={event=>{
    event.preventDefault();const form=event.currentTarget,value=new FormData(form).get("name");
    start(async()=>{const result=await addPurchaseSupplier(value);setMessage(result.error??"Supplier saved.");if(!result.error){form.reset();router.refresh();}});
  }}>
    <label htmlFor="supplier-name" className="block text-sm font-semibold">Register a supplier</label>
    <div className="flex gap-3"><Input id="supplier-name" name="name" placeholder="Supplier name" required minLength={2} maxLength={160}/><Button disabled={pending}>Save</Button></div>
    {message&&<p className="text-sm" role="status">{message}</p>}
  </form>;
}
