import { readPurchaseReturns } from "@/lib/inventory/purchases";
import { formatCurrency,formatDateTime } from "@/lib/utils";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { workspaceConfigured } from "@/lib/db/development";
import { readShareKind,validDocumentShare } from "@/lib/inventory/document-share";
import { readInventoryDocuments,readPurchaseDrafts } from "@/lib/inventory/ledger";
import { readFeatureSettings } from "@/lib/features/settings";
import { routeFeatureState } from "@/lib/features/definitions";
import { invoiceData } from "@/app/(dashboard)/sales/invoice-data";
import { creditDocumentData } from "@/app/(dashboard)/sales/credit-document-data";
import { purchaseOrderDocumentData } from "@/app/(dashboard)/purchases/orders/document-data";
import { InvoiceContent } from "@/app/(dashboard)/sales/invoice-content";
import styles from "@/app/(dashboard)/sales/receipt.module.css";

export const dynamic="force-dynamic";
export const metadata:Metadata={title:"PharmaDev document",robots:{index:false,follow:false},referrer:"no-referrer"};

export default async function SharedDocument({params}:{params:Promise<{kind:string;id:string;token:string}>}){
  const {kind:value,id,token}=await params;
  const kind=readShareKind(value);
  if(!workspaceConfigured()||!kind||!validDocumentShare(kind,id,token))notFound();
  const path=kind==="purchase-return"?"/purchases/returns":kind==="order"?"/purchases/orders":kind==="credit"?"/sales/returns":"/sales/invoices";
  if(routeFeatureState(path,(await readFeatureSettings()).policies)!=="available")notFound();
  if(kind==="purchase-return"){
    const [record]=await readPurchaseReturns(id);
    if(!record)notFound();
    return <main className="mx-auto max-w-3xl space-y-4 p-6">
      <h1 className="text-2xl font-bold">Purchase return {record.reference}</h1>
      <p>{record.supplier} · {formatDateTime(record.posted_at)} · {record.status}</p>
      <dl>{[["Supplier credit",record.amount],["Refund received",record.paid],["Refund outstanding",record.balance]].map(([label,value])=><div key={label} className="flex justify-between gap-3 border-b py-2"><dt>{label}</dt><dd>{formatCurrency(value,record.currency)}</dd></div>)}</dl>
    </main>;
  }
  const data=await load(kind,id);
  if(!data)notFound();
  return <main className="mx-auto max-w-4xl px-3 py-6 sm:p-8 print:max-w-none print:p-0">
    <p className="mb-3 text-sm text-muted-foreground print:hidden">Read-only document</p>
    {data.salesInvoice&&<style media="print">{"@page { size: A4; margin: 10mm; }"}</style>}
    <article data-paper className={styles.modern}><InvoiceContent data={data} showShare={false}/></article>
  </main>;
}

async function load(kind:NonNullable<ReturnType<typeof readShareKind>>,id:string){
  if(kind==="order"){
    const [order]=await readPurchaseDrafts(id);
    return order?purchaseOrderDocumentData(order):null;
  }
  if(kind==="credit")return (await creditDocumentData(id))?.data??null;
  const [sale]=await readInventoryDocuments("sale",id);
  return sale?invoiceData(sale):null;
}
