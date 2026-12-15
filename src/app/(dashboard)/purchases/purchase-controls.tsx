"use client";
import { useRouter } from "next/navigation";
import { useState,useTransition,type FormEvent,type ReactNode } from "react";
import { Columns3,Ellipsis,Eye,PackageCheck,Pencil,RotateCcw,Trash2 } from "lucide-react";
import Link from "@/components/ui/feature-link";
import { Button } from "@/components/ui/button";
import { DropdownMenu,DropdownMenuCheckboxItem,DropdownMenuContent,DropdownMenuItem,DropdownMenuLabel,DropdownMenuSeparator,DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle } from "@/components/ui/dialog";
import { CatalogSelect,popupItem,popupSurface } from "../inventory/medicines/catalog-fields";
import motion from "../inventory/medicines/catalog-motion.module.css";
import { Field,LedgerTable,inputStyle,tableTheme } from "../inventory/_ledger/ui";
import { usePosting } from "../inventory/_ledger/forms";
import { publishWorkspaceChange } from "@/lib/workspace-sync";
import { toast } from "sonner";
import { restoreOrder,removePurchaseDrafts,saveOrderChange,savePurchaseReturn,savePurchaseSettlement } from "./actions";
import { invoiceUnits } from "@/lib/inventory/invoice-arithmetic";
import { Checkbox } from "@/components/ui/checkbox";
import { cn,formatCurrency } from "@/lib/utils";
import { returnDispositions,type ReturnDisposition } from "@/lib/inventory/purchase-deliveries";
import type { PurchaseLine } from "@/lib/inventory/purchases";

const menuItem=cn(popupItem,"cursor-pointer gap-3 px-3 [&_svg]:size-4 [&_svg]:shrink-0");
const menuDanger=cn(menuItem,"text-destructive focus:bg-destructive/10 focus:text-destructive data-[highlighted]:text-destructive");
type Draft={id:string;version:string};

function DraftDelete({targets,onClose}:{targets:Draft[];onClose:()=>void}){
  const router=useRouter();
  const [pending,start]=useTransition();
  const [error,setError]=useState("");
  return <Dialog open onOpenChange={open=>{if(!open&&!pending)onClose();}}>
    <DialogContent>
      <DialogHeader><DialogTitle>{targets.length===1?"Delete purchase order?":`Delete ${targets.length} purchase orders?`}</DialogTitle>
      <DialogDescription>Only unreceived orders can be deleted. Their references and the reason will appear in Revoked and deleted.</DialogDescription></DialogHeader>
      <form className="space-y-4" onSubmit={event=>{
        event.preventDefault();
        const reason=new FormData(event.currentTarget).get("reason");
        start(async()=>{
          const result=await removePurchaseDrafts({targets,reason});
          if(result.error){setError(result.error);return;}
          publishWorkspaceChange();onClose();router.refresh();
        });
      }}>
        <Field label="Reason"><input className={inputStyle} name="reason" minLength={3} maxLength={500} required/></Field>
        {error&&<p className="text-sm text-destructive" role="alert">{error}</p>}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose} disabled={pending}>Cancel</Button>
          <Button variant="destructive" disabled={pending}><Trash2/>{pending?"Deleting…":"Delete"}</Button></div>
      </form>
    </DialogContent>
  </Dialog>;
}

export function PurchaseActions({href,edit,returns,receive,revoke,draft,restore,editLabel="Edit order"}:{href:string;edit?:string;editLabel?:string;returns?:string;receive?:string;revoke?:string;draft?:Draft;restore?:Draft}){
  const [deleting,setDeleting]=useState(false);
  const [restoring,startRestore]=useTransition();
  const router=useRouter();
  return <><DropdownMenu>
    <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className={tableTheme.trigger} aria-label="Purchase actions"><Ellipsis/></Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" sideOffset={6} className={cn(popupSurface,motion.popup,"min-w-52")}>
      <DropdownMenuLabel className="mb-1 border-b border-border px-2.5 pb-2 text-xs font-semibold text-muted-foreground">Purchase actions</DropdownMenuLabel>
      <DropdownMenuItem asChild className={menuItem}><Link href={href}><Eye className="text-primary"/>View details</Link></DropdownMenuItem>
      {restore&&<DropdownMenuItem disabled={restoring} className={menuItem} onSelect={()=>startRestore(async()=>{
        try{
          const result=await restoreOrder(restore);
          if(result.error){toast.error(result.error);return;}
          publishWorkspaceChange();
          router.refresh();
          toast.success("Order restored. Find it in Current orders.");
        }catch{toast.error("Could not confirm restoration. Refresh the order list before retrying.");}
      })}><RotateCcw className="text-primary"/>Restore order</DropdownMenuItem>}
      {edit&&<DropdownMenuItem asChild className={menuItem}><Link href={edit}><Pencil className="text-primary"/>{editLabel}</Link></DropdownMenuItem>}
      {receive&&<DropdownMenuItem asChild className={menuItem}><Link href={receive}><PackageCheck className="text-primary"/>Receive goods</Link></DropdownMenuItem>}
      {returns&&<DropdownMenuItem asChild className={menuItem}><Link href={returns}><RotateCcw className="text-primary"/>Return items</Link></DropdownMenuItem>}
      {(revoke||draft)&&<DropdownMenuSeparator className="my-1 bg-border"/>}
      {revoke&&<DropdownMenuItem asChild className={menuDanger}><Link href={revoke}><RotateCcw/>Revoke {receive?"order":"purchase"}</Link></DropdownMenuItem>}
      {draft&&<DropdownMenuItem className={menuDanger} onSelect={()=>setDeleting(true)}><Trash2/>Delete order</DropdownMenuItem>}
    </DropdownMenuContent>
  </DropdownMenu>{deleting&&draft&&<DraftDelete targets={[draft]} onClose={()=>setDeleting(false)}/>}</>;
}
export function PurchaseColumnsTable({columns,rows,selection,query,defaults=columns,title="Purchases",preference="pharmadev_purchase_columns",preferencePath="/purchases",drafts,required=[],toolbar}:{toolbar?:ReactNode;required?:string[];drafts?:(Draft|null)[];title?:string;preference?:string;preferencePath?:string;defaults?:string[];columns:string[];rows:ReactNode[][];selection:string;query:string}){
  const router=useRouter();
  const [draftIds,setDraftIds]=useState<string[]>([]);
  const [deleting,setDeleting]=useState(false);
  const eligible=(drafts??[]).flatMap(draft=>draft?[draft]:[]);
  const selectedDrafts=eligible.filter(draft=>draftIds.includes(draft.id));
  const checkboxColumn=eligible.length?["Select"]:[];
  const keys=selection?selection.split(","):defaults;
  const selected=columns.map((column,index)=>({column,index})).filter(({column,index})=>index===0||column==="Actions"||required.includes(column)||keys.includes(column));
  return <div className="space-y-3">
    <div className={cn("flex flex-wrap items-center justify-end gap-3",toolbar&&"rounded-xl border bg-card p-3")}>
      {toolbar}
      {eligible.length>0&&<label className="mr-auto flex items-center gap-2 text-sm"><Checkbox checked={selectedDrafts.length===eligible.length?true:selectedDrafts.length?"indeterminate":false}
        onCheckedChange={checked=>setDraftIds(checked?eligible.map(d=>d.id):[])}/> Select all eligible drafts</label>}
      {selectedDrafts.length>0&&<Button type="button" variant="outline" className="text-destructive" disabled={selectedDrafts.length>100} onClick={()=>setDeleting(true)}><Trash2/>Delete selected ({selectedDrafts.length})</Button>}
      {deleting&&<DraftDelete targets={selectedDrafts} onClose={()=>{setDeleting(false);setDraftIds([]);}}/>}
      <DropdownMenu>
      <DropdownMenuTrigger asChild><Button variant="outline"><Columns3/>Columns</Button></DropdownMenuTrigger>
      <DropdownMenuContent className={`${popupSurface} ${motion.popup}`} align="end">
        <DropdownMenuLabel>Visible columns</DropdownMenuLabel>
        {columns.slice(1,-1).filter(label=>!required.includes(label)).map(label=><DropdownMenuCheckboxItem className={popupItem} key={label} checked={keys.includes(label)} onCheckedChange={checked=>{
          const params=new URLSearchParams(query);
          params.set("columns",(checked?[...keys,label]:keys.filter(key=>key!==label)).join(","));
          document.cookie=`${preference}=${encodeURIComponent(params.get("columns")??"")}; Path=${preferencePath}; Max-Age=31536000; SameSite=Lax`;
          router.replace(`?${params}`,{scroll:false});
        }}>{label}</DropdownMenuCheckboxItem>)}
      </DropdownMenuContent>
    </DropdownMenu></div>
    <LedgerTable title={title} columns={[...checkboxColumn,...selected.map(({column})=>column)]} rows={rows.map((row,index)=>{
      const draft=drafts?.[index];
      return [...(checkboxColumn.length?[draft?<Checkbox key="select" aria-label="Select purchase order" checked={draftIds.includes(draft.id)}
        onCheckedChange={checked=>setDraftIds(ids=>checked?[...ids,draft.id]:ids.filter(id=>id!==draft.id))}/>:null]:[]),...selected.map(({index})=>row[index])];
    })}/>
  </div>;
}
export function PurchaseStatus({value}:{value:string}){
  const tone=["Paid","Received","Refunded"].includes(value)?"bg-success/10 text-success":
    ["Revoked","Deleted","Unpaid","Fully returned"].includes(value)?"bg-destructive/10 text-destructive":
    /Part|due/.test(value)?"bg-warning/10 text-warning":"bg-muted text-foreground";
  return <span className={`rounded-full px-2 py-1 text-xs font-semibold ${tone}`}>{value}</span>;
}
const reasons=["Duplicate entry","Incorrect supplier or invoice","Wrong item or quantity","Damaged or expired goods"];
export function PurchaseChange({id,version,lines=[],currency="",allowDelete=false,initialOperation=null,orderVersion}:{orderVersion?:string;initialOperation?:"return"|"revoke"|null;id:string;version?:string;lines?:PurchaseLine[];currency?:string;allowDelete?:boolean}){
  const [operation,setOperation]=useState<"return"|"revoke"|"delete"|null>(initialOperation);
  const [reason,setReason]=useState("");
  const [quantityError,setQuantityError]=useState("");
  const [disposition,setDisposition]=useState<ReturnDisposition|null>(null);
  const chooseDisposition=operation==="return"&&!!orderVersion;
  const {submit,error,pending}=usePosting();
  function change(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(!operation)return;
    const data=new FormData(event.currentTarget);
    const selected=operation==="return"?lines.map(line=>({layerId:line.id,quantity:Number(data.get(line.id)),available:line.available})):[];
    if(selected.some(line=>!Number.isInteger(line.quantity)||line.quantity<0||line.quantity>line.available)
      || (operation==="return"&&!selected.some(line=>line.quantity>0))){
      setQuantityError("Enter a whole return quantity within the available stock.");
      return;
    }
    if(chooseDisposition&&!disposition){
      setQuantityError("Choose how to handle the remaining purchase order.");
      return;
    }
    setQuantityError("");
    submit(async request=>{
      const next=version?"/purchases/orders?closed=yes":`/purchases/returns/${request}`;
      const result=version?await saveOrderChange({id,version,edit:{operation,reason}}):await savePurchaseReturn(request,{
        id,operation,reason,disposition:chooseDisposition?disposition??undefined:undefined,orderVersion:chooseDisposition?orderVersion:undefined,lines:selected.filter(line=>line.quantity>0).map(({layerId,quantity})=>({layerId,quantity})),
      });
      return {...result,next};
    });
  }
  return <div id="changes" className="flex flex-wrap gap-2">
    {!version&&lines.length>0&&<Button variant="outline" onClick={()=>{setReason("");setDisposition(null);setQuantityError("");setOperation("return");}}>Return items</Button>}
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
          {chooseDisposition&&<fieldset className="space-y-2">
            <legend className="mb-2 font-semibold">What should happen to the purchase order?</legend>
            {(Object.entries(returnDispositions) as [ReturnDisposition,(typeof returnDispositions)[ReturnDisposition]][]).map(([value,option])=>
              <label key={value} className={cn("flex cursor-pointer gap-3 rounded-lg border p-3",disposition===value&&"border-primary bg-primary/5")}>
                <input type="radio" className="mt-1 accent-primary" name="order-disposition" checked={disposition===value} onChange={()=>setDisposition(value)} required/>
                <span><span className="block text-sm font-semibold">{option.label}</span><span className="text-sm text-muted-foreground">{option.detail}</span></span>
              </label>)}
            <p className="text-xs text-muted-foreground">All options post a supplier credit. Record any money received separately on the return.</p>
          </fieldset>}
          <div className="flex flex-wrap gap-2">{reasons.map(value=><Button key={value} type="button" size="sm" variant="outline" onClick={()=>setReason(value)}>{value}</Button>)}</div>
          <Field label="Reason"><textarea className={`${inputStyle} h-auto py-2`} rows={3} required minLength={3} maxLength={500} value={reason} onChange={event=>setReason(event.target.value)}/></Field>
          {(quantityError||error)&&<p role="alert" className="text-sm text-destructive">{quantityError||error}</p>}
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
  const [amount,setAmount]=useState("");
  const amountUnits=/^\d+(?:\.\d{0,4})?$/.test(amount)?invoiceUnits(amount):BigInt(0);
  const exceedsLimit=amountUnits>invoiceUnits(limit);
  return <form id="purchase-payment" className="space-y-3 border-t pt-4" onSubmit={event=>{
    event.preventDefault();
    const form=event.currentTarget;
    const data=new FormData(form);
    if(exceedsLimit||amountUnits<=BigInt(0))return;
    submit(async request=>{
      const result=await savePurchaseSettlement(request,{document:id,amount:data.get("amount"),method:data.get("method"),refund});
      if(!result.error){form.reset();setAmount("");}
      return {...result,next:next??`/purchases/${refund?"returns":"all"}/${id}`};
    });
  }}>
    <div className="flex flex-wrap items-end gap-3">
      <Field label={refund?"Refund received":"Payment amount"}><input name="amount" className={inputStyle} type="number" min="0.0001" max={limit} step="0.0001" required value={amount} onChange={event=>setAmount(event.target.value)}/></Field>
      <Field label="Method"><CatalogSelect label="Method" name="method" defaultValue="Bank transfer" items={["Bank transfer","Cash","Card","Mobile","Other"].map(value=>({value,label:value}))}/></Field>
      <Button disabled={pending||exceedsLimit||amountUnits<=BigInt(0)}>{pending?"Recording…":refund?"Record refund":"Record payment"}</Button>
    </div>
    {exceedsLimit&&<p role="alert" className="text-sm text-destructive">The amount exceeds the current outstanding balance.</p>}
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  </form>;
}
