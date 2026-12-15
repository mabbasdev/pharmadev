"use client";

import { useEffect, useState, useTransition } from "react";
import { Columns3, Eye, FileText } from "lucide-react";
import type { PricingTier } from "@/lib/inventory/pricing-tier";
import { PricingBadge } from "@/components/ui/pricing-badge";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { SearchInput } from "@/components/ui/search-input";
import Link from "@/components/ui/feature-link";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";
import { shipmentLabels } from "@/lib/reporting/sales-columns";
import { saleColumns, type SaleColumn } from "@/lib/inventory/invoices";
import type { InventoryDocument } from "@/lib/inventory/ledger-types";
import { Header, LedgerTable } from "../inventory/_ledger/ui";
import { CatalogSelect, popupSurface } from "../inventory/medicines/catalog-fields";
import { SaleActionsMenu } from "./sale-actions-menu";
import motion from "../inventory/medicines/catalog-motion.module.css";
import { SaleStatus } from "./sale-status";
import { PrintPicker } from "./print-picker";
import { ExportButtons } from "../reports/report-controls";
import { saveSaleColumns } from "./sales-actions";

const statuses = ["Paid","Partial","Unpaid","Partially refunded","Refunded","Revised"];

export function SalesList({rows,invoices,history=false,hidden:initialHidden,query,status,pricing,page,more,seller,sellers,restricted}: {
  rows:InventoryDocument[];invoices:boolean;history?:boolean;hidden:SaleColumn[];query:string;status:string;pricing:PricingTier|"";page:number;more:boolean;seller:string;restricted?:boolean;sellers:{id:string;name:string}[];
}) {
  const router=useRouter();
  const [text,setText]=useState(query);
  const [hidden,setHidden]=useState(initialHidden);
  const [selected,setSelected]=useState<string[]>([]);
  const [feedback,setFeedback]=useState("");
  const [pending,start]=useTransition();
  const path=history?"/sales/history":invoices?"/sales/invoices":"/sales/all";
  useEffect(()=>{
    const next=text.trim();
    if(next===query)return;
    const task=window.setTimeout(()=>{
      const params=new URLSearchParams();
      if(next)params.set("q",next);
      if(status)params.set("status",status);
      if(seller)params.set("seller",seller);
      if(pricing)params.set("pricing",pricing);
      router.replace(params.size?`${path}?${params}`:path,{scroll:false});
    },250);
    return ()=>window.clearTimeout(task);
  },[text,query,path,status,seller,pricing,router]);
  function url(next:{query?:string;status?:string;page?:number;seller?:string;pricing?:string}) {
    const params=new URLSearchParams();
    const q=next.query??query,s=next.status??status,p=next.page??1;
    if(q)params.set("q",q);
    if(s&&s!=="all")params.set("status",s);
    const person=next.seller??seller;
    if(person&&person!=="all")params.set("seller",person);
    const tier=next.pricing??pricing;
    if(tier&&tier!=="all")params.set("pricing",tier);
    if(p>1)params.set("page",String(p));
    return params.size?`${path}?${params}`:path;
  }
  const visible=(Object.keys(saleColumns) as SaleColumn[]).filter(key=>!hidden.includes(key));
  const selectedOnPage=rows.filter(row=>selected.includes(row.id)).map(row=>row.id);
  const exportQuery=new URLSearchParams({q:query,status,columns:visible.join(",")});
  if(seller)exportQuery.set("seller",seller);
  if(pricing)exportQuery.set("pricing",pricing);
  if(history)exportQuery.set("history","1");
  if(selectedOnPage.length)exportQuery.set("ids",selectedOnPage.join(","));
  function cell(row:InventoryDocument,key:SaleColumn) {
    switch(key){
      case "net":return formatCurrency(row.subtotal??row.net??0,row.currency);
      case "tax":case "total":case "paid":case "balance":return formatCurrency(row[key]??0,row.currency);
      case "posted_at":return formatDateTime(row.posted_at);
      case "customer":return row.customer_id&&!restricted
        ? <Link className="text-primary hover:underline" href={`/customers/all/${row.customer_id}`}>{row.customer||"Customer"}</Link>
        : row.customer||"Walk-in";
      case "regular_pricing":return row.pricing_tier==="warranty"?"—":<PricingBadge tier="regular"/>;
      case "warranty_pricing":return row.pricing_tier==="warranty"?<PricingBadge tier="warranty"/>:"—";
      case "payment_status":return <SaleStatus status={row.payment_status}/>;
      case "shipment_status":return shipmentLabels[row.shipment_status as keyof typeof shipmentLabels]??"—";
      case "payment":return <span className="capitalize">{row.payment||"—"}</span>;
      default:return row[key]??"—";
    }
  }
  return <main className="space-y-5">
    <Header title={history?"Sales History":invoices?"Invoices":"All Sales"} description={history?"Review posted and archived sales, invoices and refunds.":invoices?"Find, view and print sales invoices.":"Review orders, payments and refunds."}
      actions={<div className="flex flex-wrap items-center gap-2">{selectedOnPage.length>0&&<Button variant="ghost" onClick={()=>setSelected([])}>Clear {selectedOnPage.length} selected</Button>}<ExportButtons path={invoices?"/sales/invoices/export":"/sales/all/export"} query={exportQuery.toString()}/></div>}/>
    <div className="grid gap-2 rounded-xl border bg-card p-3 md:grid-cols-2 xl:grid-cols-[minmax(12rem,1fr)_repeat(4,auto)]">
      <div className="min-w-0">
        <SearchInput aria-label={invoices?"Search invoices":"Search sales"} value={text} onChange={event=>{setSelected([]);setText(event.target.value);}}
          placeholder="Search invoice, customer or warehouse" maxLength={160} className="min-w-0"/>
      </div>
      <CatalogSelect label="Payment status" value={status||"all"} onChange={value=>{setSelected([]);router.push(url({status:value,query:text.trim()}));}}
        items={[{value:"all",label:"All payment statuses"},...statuses.map(value=>({value,label:value}))]}/>
      <CatalogSelect label="Sale type" value={pricing||"all"} onChange={value=>{setSelected([]);router.push(url({pricing:value,query:text.trim()}));}}
        items={[{value:"all",label:"All sale types"},{value:"regular",label:"Regular sale"},{value:"warranty",label:"Warranty sale"}]}/>
      {sellers.length>0&&<CatalogSelect label="Seller" value={seller||"all"} onChange={value=>{setSelected([]);router.push(url({seller:value}));}}
        items={[{value:"all",label:"All sellers"},...sellers.map(s=>({value:s.id,label:s.name}))]}/>}
      {!invoices&&!history&&<DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="outline" className="border-border bg-background text-foreground hover:bg-muted dark:text-foreground" aria-label="Sales columns"><Columns3/>Columns</Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className={`${popupSurface} ${motion.popup} min-w-56`}>
          {(Object.entries(saleColumns) as [SaleColumn,string][]).map(([key,label])=><DropdownMenuCheckboxItem key={key}
            className="focus:bg-muted focus:text-foreground" disabled={pending} checked={!hidden.includes(key)} onSelect={event=>event.preventDefault()}
            onCheckedChange={checked=>{
              const next=checked?hidden.filter(value=>value!==key):[...hidden,key];
              setFeedback("");start(async()=>{
                const message=await saveSaleColumns(next).catch(()=>"Could not save your column preferences.");
                if(message)setFeedback(message);else setHidden(next);
              });
            }}>{label}</DropdownMenuCheckboxItem>)}
        </DropdownMenuContent>
      </DropdownMenu>}
    </div>
    {feedback&&<p role="alert" className="text-sm text-destructive">{feedback}</p>}
    {invoices ? <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map(row=><article key={row.id} className="min-w-0 rounded-xl border bg-card p-4 transition-colors hover:border-primary/35">
          <header className="mb-3 flex items-start gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><FileText className="size-4"/></span>
            <div className="min-w-0 flex-1"><h2 className="truncate text-sm font-bold">{row.reference}</h2><p className="text-xs text-muted-foreground">{formatDate(row.posted_at)}</p></div>
            <SaleStatus status={row.payment_status}/>
          </header>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Customer</dt><dd className="break-words text-right">{row.customer||"Walk-in"}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Items</dt><dd>{row.units}</dd></div>
            <div className="flex justify-between border-t pt-2 font-semibold"><dt>Total</dt><dd>{formatCurrency(row.total??0,row.currency)}</dd></div>
          </dl>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button variant="secondary" asChild><Link href={`${path}/${row.id}`}><Eye/>View</Link></Button>
            <PrintPicker invoice={row.reference} href={`${path}/${row.id}/receipt`} compact/>
          </div>
        </article>)}
      </div>
      {!rows.length&&<p className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">No invoices found.</p>}
    </> :
      <LedgerTable title="Sales" columns={["Select","Invoice",...visible.map(key=>saleColumns[key]),...(history?["Record"]:["Actions"])]}
        rows={rows.map(row=>[
          <Checkbox key="selection" aria-label={`Select ${row.reference}`} checked={selected.includes(row.id)} onCheckedChange={checked=>setSelected(current=>checked?[...current,row.id]:current.filter(id=>id!==row.id))}/>,
          <Link key="invoice" href={`${path}/${row.id}`} className="font-semibold text-primary underline-offset-4 hover:underline">{row.reference}</Link>,
          ...visible.map(key=>cell(row,key)),
          history ? (row.archived_at?"Archived":"Active") : <SaleActionsMenu key="actions" id={row.id} invoice={row.reference} paid={row.paid} status={row.payment_status} archived={!!row.archived_at}/>,
        ])}/>}
    {(page>1||more)&&<nav aria-label="Sales pages" className="flex flex-wrap gap-2">
      {page>1&&<Button variant="outline" asChild><Link href={url({page:page-1})}>Previous</Link></Button>}
      {more&&<Button variant="outline" asChild><Link href={url({page:page+1})}>Next</Link></Button>}
    </nav>}
  </main>;
}
