"use client";

import { useState, useTransition } from "react";
import { Columns3, Download, Eye, FileText, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { SearchInput } from "@/components/ui/search-input";
import Link from "@/components/ui/feature-link";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";
import { saleColumns, type SaleColumn } from "@/lib/inventory/invoices";
import type { InventoryDocument } from "@/lib/inventory/ledger-types";
import { Header, LedgerTable } from "../inventory/_ledger/ui";
import { CatalogSelect, popupSurface } from "../inventory/medicines/catalog-fields";
import { SaleActionsMenu } from "./sale-actions-menu";
import { SaleStatus } from "./sale-status";
import { PrintPicker } from "./print-picker";
import { saveSaleColumns } from "./sales-actions";

const statuses = ["Paid","Partial","Unpaid","Refunded"];
const currencyFields=new Set<SaleColumn>(["net","tax","total","paid","balance"]);

export function SalesList({rows,invoices,hidden:initialHidden,query,status,page,more}: {
  rows:InventoryDocument[];invoices:boolean;hidden:SaleColumn[];query:string;status:string;page:number;more:boolean;
}) {
  const router=useRouter();
  const [text,setText]=useState(query);
  const [hidden,setHidden]=useState(initialHidden);
  const [feedback,setFeedback]=useState("");
  const [pending,start]=useTransition();
  const path=invoices?"/sales/invoices":"/sales/all";
  function url(next:{query?:string;status?:string;page?:number}) {
    const params=new URLSearchParams();
    const q=next.query??query,s=next.status??status,p=next.page??1;
    if(q)params.set("q",q);
    if(s&&s!=="all")params.set("status",s);
    if(p>1)params.set("page",String(p));
    return params.size?`${path}?${params}`:path;
  }
  const visible=(Object.keys(saleColumns) as SaleColumn[]).filter(key=>!hidden.includes(key));
  function cell(row:InventoryDocument,key:SaleColumn) {
    if(currencyFields.has(key))return formatCurrency(String(row[key]??0),row.currency);
    switch(key){
      case "posted_at":return formatDateTime(row.posted_at);
      case "customer":return row.customer||"Walk-in";
      case "payment_status":return <SaleStatus status={row.payment_status}/>;
      case "payment":return <span className="capitalize">{row.payment||"—"}</span>;
      default:return row[key]??"—";
    }
  }
  return <main className="space-y-5">
    <Header title={invoices?"Invoices":"All Sales"} description={invoices?"Find, view and print sales invoices.":"Review orders, payments and refunds."}
      actions={invoices&&<Button variant="outline" asChild><Link href="/sales/invoices/export" download><Download/>Export All</Link></Button>}/>
    <div className="grid gap-2 rounded-xl border bg-card p-3 md:grid-cols-[1fr_auto_auto]">
      <form className="flex gap-2" onSubmit={event=>{event.preventDefault();router.push(url({query:text.trim()}));}}>
        <SearchInput aria-label={invoices?"Search invoices":"Search sales"} value={text} onChange={event=>{setText(event.target.value);if(!event.target.value&&query)router.push(url({query:""}));}}
          placeholder="Search invoice, customer or warehouse" maxLength={160} className="min-w-0"/>
        <Button type="submit" variant="outline" aria-label="Search"><Search/></Button>
      </form>
      <CatalogSelect label="Payment status" value={status||"all"} onChange={value=>router.push(url({status:value,query:text.trim()}))}
        items={[{value:"all",label:"All payment statuses"},...statuses.map(value=>({value,label:value}))]}/>
      {!invoices&&<DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="outline" aria-label="Sales columns"><Columns3/>Columns</Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className={popupSurface}>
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
      <LedgerTable title="Sales" columns={["Invoice",...visible.map(key=>saleColumns[key]),"Actions"]}
        rows={rows.map(row=>[
          <Link key="invoice" href={`${path}/${row.id}`} className="font-semibold text-primary underline-offset-4 hover:underline">{row.reference}</Link>,
          ...visible.map(key=>cell(row,key)),
          <SaleActionsMenu key="actions" id={row.id} invoice={row.reference} paid={row.paid} currency={row.currency} status={row.payment_status}/>,
        ])}/>}
    {(page>1||more)&&<nav aria-label="Sales pages" className="flex flex-wrap gap-2">
      {page>1&&<Button variant="outline" asChild><Link href={url({page:page-1})}>Previous</Link></Button>}
      {more&&<Button variant="outline" asChild><Link href={url({page:page+1})}>Next</Link></Button>}
    </nav>}
  </main>;
}
