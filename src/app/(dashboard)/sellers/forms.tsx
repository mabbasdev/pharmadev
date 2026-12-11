"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field,inputStyle } from "../inventory/_ledger/ui";
import { changeSellerShare,changeWorkspacePassword,saveSeller,setSellerAccess } from "./actions";
import type { Seller } from "@/lib/sellers/data";

function Feedback({state}:{state:{message?:string;error?:string}}){
  return <>{state.error&&<p role="alert" className="text-sm text-destructive">{state.error}</p>}
    {state.message&&<p role="status" className="text-sm text-muted-foreground">{state.message}</p>}</>;
}
export function SellerForm({seller}:{seller?:Seller}){
  const [state,action,pending]=useActionState(saveSeller,{});
  return <form action={action} className="space-y-4">
    {seller&&<input name="id" type="hidden" value={seller.id}/>}
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Full name"><input required name="name" maxLength={160} defaultValue={seller?.name} placeholder="e.g. Ali Khan" className={inputStyle}/></Field>
      <Field label="Email"><input required name="email" type="email" maxLength={160} defaultValue={seller?.email} placeholder="seller@example.com" className={inputStyle}/></Field>
      <Field label="Phone"><input name="phone" type="tel" maxLength={50} defaultValue={seller?.phone} placeholder="+92 300 0000000" className={inputStyle}/></Field>
    </div>
    {!seller&&<PasswordFields/>}
    <Feedback state={state}/><Button disabled={pending}>{seller?"Save profile":"Create seller"}</Button>
  </form>;
}
function PasswordFields(){
  return <div className="grid gap-3 sm:grid-cols-2">
    <Field label="New password"><input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required className={inputStyle}/></Field>
    <Field label="Confirm password"><input name="confirm" type="password" autoComplete="new-password" minLength={12} maxLength={128} required className={inputStyle}/></Field>
  </div>;
}
export function PasswordForm({sellers}:{sellers?:Seller[]}){
  const [state,action,pending]=useActionState(changeWorkspacePassword,{});
  return <form action={action} className="space-y-4">
    {sellers?<Field label="Seller"><select name="seller" defaultValue="" required className={inputStyle}>
      <option value="" disabled>Select a seller</option>{sellers.map(s=><option key={s.id} value={s.id}>{s.name} · {s.email}</option>)}
    </select></Field>:<Field label="Current password"><input name="current" type="password" autoComplete="current-password" maxLength={128} required className={inputStyle}/></Field>}
    <PasswordFields/><Feedback state={state}/><Button disabled={pending}>{sellers?"Reset seller password":"Change password"}</Button>
  </form>;
}
export function SellerAccessForm({seller}:{seller:Seller}){
  const [state,action,pending]=useActionState(setSellerAccess,{});
  return <form action={action} className="space-y-3">
    <input type="hidden" name="id" value={seller.id}/>
    <div className="flex flex-wrap gap-2">
      <Button name="operation" value={seller.revoked?"activate":"deactivate"} disabled={pending} variant="outline">{seller.revoked?"Activate":"Deactivate"}</Button>
      <Button name="operation" value="archive" disabled={pending} variant="destructive"
        onClick={event=>{if(!window.confirm("Archive this seller and revoke their access? Sales and returns will stay in history."))event.preventDefault();}}>Archive seller</Button>
    </div>
    <Feedback state={state}/>
  </form>;
}
export function SellerShareForm({id,tokenHash}:{id:string;tokenHash?:string}){
  const [state,action,pending]=useActionState(changeSellerShare,{});
  return <form action={action} className="space-y-3">
    <input type="hidden" name="id" value={id}/>
    {tokenHash?<><input type="hidden" name="key" value={tokenHash}/><Button name="operation" value="revoke" variant="outline" disabled={pending}>Revoke</Button></>:
      <><Field label="Expires after (hours)"><input type="number" name="hours" required min={1} max={720} defaultValue={24} className={inputStyle}/></Field>
        <Button disabled={pending}>Create read-only link</Button></>}
    <Feedback state={state}/>
    {state.link&&<div className="flex gap-2"><input aria-label="Read-only link" readOnly value={state.link} className={inputStyle} onFocus={e=>e.target.select()}/>
      <Button type="button" variant="outline" onClick={()=>void navigator.clipboard.writeText(state.link!)}>Copy</Button></div>}
  </form>;
}
