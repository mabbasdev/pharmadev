"use client";
import { useRouter } from "next/navigation";
import { useState,type FormEvent,type ReactNode } from "react";
import { Columns3,Ellipsis,Eye,PackageCheck,Pencil,RotateCcw } from "lucide-react";
import Link from "@/components/ui/feature-link";
import { Button } from "@/components/ui/button";
import { DropdownMenu,DropdownMenuCheckboxItem,DropdownMenuContent,DropdownMenuItem,DropdownMenuLabel,DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle } from "@/components/ui/dialog";
import { CatalogSelect,popupSurface } from "../inventory/medicines/catalog-fields";
import motion from "../inventory/medicines/catalog-motion.module.css";
import { Field,LedgerTable,inputStyle,tableTheme } from "../inventory/_ledger/ui";
import { usePosting } from "../inventory/_ledger/forms";
import { saveOrderChange,savePurchaseReturn,savePurchaseSettlement } from "./actions";
import { formatCurrency } from "@/lib/utils";
import type { PurchaseLine } from "@/lib/inventory/purchases";

export function PurchaseActions({href,edit,returns,receive}:{href:string;edit?:string;returns?:string;receive?:string}){
  return <DropdownMenu>
    <DropdownMenuTrigger asChild><Button variant="ghost" className={tableTheme.trigger} aria-label="Purchase actions"><Ellipsis/></Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className={`${popupSurface} ${motion.popup}`}>
      <DropdownMenuLabel>Purchase actions</DropdownMenuLabel>
      <DropdownMenuItem asChild><Link href={href}><Eye/>View details</Link></DropdownMenuItem>
      {edit&&<DropdownMenuItem asChild><Link href={edit}><Pencil/>Edit order</Link></DropdownMenuItem>}
      {receive&&<DropdownMenuItem asChild><Link href={receive}><PackageCheck/>Receive goods</Link></DropdownMenuItem>}
      {returns&&<DropdownMenuItem asChild><Link href={returns}><RotateCcw/>{edit||receive?"Manage order":"Return or revoke"}</Link></DropdownMenuItem>}
    </DropdownMenuContent>
  </DropdownMenu>;
}
export function PurchaseColumnsTable({columns,rows,selection,query,defaults=columns,title="Purchases",preference="pharmadev_purchase_columns"}:{title?:string;preference?:string;defaults?:string[];columns:string[];rows:ReactNode[][];selection:string;query:string}){
  const router=useRouter();
  const keys=selection?selection.split(","):defaults;
  const selected=columns.map((column,index)=>({column,index})).filter(({column,index})=>index===0||column==="Actions"||keys.includes(column));
  return <div className="space-y-3">
    <div className="flex justify-end"><DropdownMenu>
      <DropdownMenuTrigger asChild><Button variant="outline"><Columns3/>Columns</Button></DropdownMenuTrigger>
      <DropdownMenuContent className={`${popupSurface} ${motion.popup}`} align="end">
        <DropdownMenuLabel>Visible columns</DropdownMenuLabel>
        {columns.slice(1,-1).map(label=><DropdownMenuCheckboxItem key={label} checked={keys.includes(label)} onCheckedChange={checked=>{
          const params=new URLSearchParams(query);
          params.set("columns",(checked?[...keys,label]:keys.filter(key=>key!==label)).join(","));
          document.cookie=`${preference}=${encodeURIComponent(params.get("columns")??"")}; Path=/purchases; Max-Age=31536000; SameSite=Lax`;
          router.replace(`?${params}`,{scroll:false});
        }}>{label}</DropdownMenuCheckboxItem>)}
      </DropdownMenuContent>
    </DropdownMenu></div>
    <LedgerTable title={title} columns={selected.map(({column})=>column)} rows={rows.map(row=>selected.map(({index})=>row[index]))}/>
  </div>;
}
export function PurchaseStatus({value}:{value:string}){
  const tone=["Paid","Received","Refunded"].includes(value)?"bg-success/10 text-success":
    ["Revoked","Deleted","Unpaid"].includes(value)?"bg-destructive/10 text-destructive":
    /Part|due/.test(value)?"bg-warning/10 text-warning":"bg-muted text-foreground";
  return <span className={`rounded-full px-2 py-1 text-xs font-semibold ${tone}`}>{value}</span>;
}
const reasons=["Duplicate entry","Incorrect supplier or invoice","Wrong item or quantity","Damaged or expired goods"];
export function PurchaseChange({id,version,lines=[],currency="",allowDelete=false}:{id:string;version?:string;lines?:PurchaseLine[];currency?:string;allowDelete?:boolean}){
  const [operation,setOperation]=useState<"return"|"revoke"|"delete"|null>(null);
  const [reason,setReason]=useState("");
  const {submit,error,pending}=usePosting();
  function change(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(!operation)return;
    const data=new FormData(event.currentTarget);
    submit(async request=>{
      const next=version?"/purchases/orders?closed=yes":`/purchases/returns/${request}`;
      const result=version?await saveOrderChange({id,version,edit:{operation,reason}}):await savePurchaseReturn(request,{
        id,operation,reason,lines:operation==="return"?lines.map(line=>({layerId:line.id,quantity:Number(data.get(line.id))})).filter(line=>line.quantity>0):[],
      });
      return {...result,next};
    });
  }
  return <div id="changes" className="flex flex-wrap gap-2">
    {!version&&lines.length>0&&<Button variant="outline" onClick={()=>{setReason("");setOperation("return");}}>Return items</Button>}
    <Button variant="outline" className="text-destructive" onClick={()=>{setReason("");setOperation("revoke");}}>{version?"Revoke order":"Revoke purchase"}</Button>
    {version&&allowDelete&&<Button variant="ghost" className="text-destructive" onClick={()=>{setReason("");setOperation("delete");}}>Delete draft</Button>}
    <Dialog open={!!operation} onOpenChange={open=>{if(!open&&!pending)setOperation(null);}}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>{operation==="return"?"Return items":operation==="delete"?"Delete draft":"Revoke "+(version?"order":"purchase")}</DialogTitle>
          <DialogDescription>{version?"The order and reason stay in its history. Posted receipts are retained.":operation==="return"?"Return units that are still in the original warehouse.":"Revoke a receipt if all its units are still in the original warehouse. A supplier credit will be posted."}</DialogDescription></DialogHeader>
        <form className="space-y-4" onSubmit={change}>
          {operation==="return"&&<LedgerTable title="Return quantities" columns={["Medicine","Lot","Available","Unit cost","Return quantity"]}
            rows={lines.map(line=>[line.name,line.lot,line.available,formatCurrency(line.unit_cost,currency),
              <input key={line.id} name={line.id} aria-label={`Return quantity for ${line.name} lot ${line.lot}`} className={`${inputStyle} w-24`} type="number" min={0} max={line.available} defaultValue={0} required/>])}/>}
          <div className="flex flex-wrap gap-2">{reasons.map(value=><Button key={value} type="button" size="sm" variant="outline" onClick={()=>setReason(value)}>{value}</Button>)}</div>
          <Field label="Reason"><textarea className={`${inputStyle} h-auto py-2`} rows={3} required minLength={3} maxLength={500} value={reason} onChange={event=>setReason(event.target.value)}/></Field>
          {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={pending} onClick={()=>setOperation(null)}>Cancel</Button>
            <Button variant={operation==="return"?"default":"destructive"} disabled={pending}>{pending?"Saving…":"Confirm "+operation}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  </div>;
}

export function OrderSettlement({order,receipts}:{order:string;receipts:{id:string;reference:string;balance:string;currency:string}[]}){
  const [selected,setSelected]=useState("");
  const receipt=receipts.find(r=>r.id===selected)??receipts[0];
  if(!receipt)return null;
  return <div id="order-payment" className="space-y-3 rounded-xl border bg-background/50 p-4">
    <h3 className="font-semibold">Record a supplier payment</h3>
    <Field label="Apply payment to receipt"><CatalogSelect label="Receipt to pay" value={receipt.id} onChange={setSelected}
      items={receipts.map(r=>({value:r.id,label:`${r.reference} · ${formatCurrency(r.balance,r.currency)} due`}))}/></Field>
    <PurchaseSettlementForm key={receipt.id} id={receipt.id} limit={receipt.balance} next={`/purchases/orders/${order}`}/>
  </div>;
}

export function PurchaseSettlementForm({id,limit,refund=false,next}:{id:string;limit:string;refund?:boolean;next?:string}){
  const {submit,error,pending}=usePosting();
  return <form id="purchase-payment" className="space-y-3 border-t pt-4" onSubmit={event=>{
    event.preventDefault();
    const form=event.currentTarget;
    const data=new FormData(form);
    submit(async request=>{
      const result=await savePurchaseSettlement(request,{document:id,amount:data.get("amount"),method:data.get("method"),refund});
      if(!result.error)form.reset();
      return {...result,next:next??`/purchases/${refund?"returns":"all"}/${id}`};
    });
  }}>
    <div className="flex flex-wrap items-end gap-3">
      <Field label={refund?"Refund received":"Payment amount"}><input name="amount" className={inputStyle} type="number" min="0.0001" max={limit} step="0.0001" required/></Field>
      <Field label="Method"><CatalogSelect label="Method" name="method" defaultValue="Bank transfer" items={["Bank transfer","Cash","Card","Other"].map(value=>({value,label:value}))}/></Field>
      <Button disabled={pending}>{pending?"Recording…":refund?"Record refund":"Record payment"}</Button>
    </div>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  </form>;
}
