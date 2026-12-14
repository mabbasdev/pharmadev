"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Download, Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { InvoiceData } from "@/lib/inventory/invoices";
import { CatalogSelect } from "../inventory/medicines/catalog-fields";
import styles from "./receipt.module.css";

export function ReceiptControls({ children, thermalChildren, data, initialFormat }: { children: ReactNode; thermalChildren?:ReactNode; data:InvoiceData; initialFormat:"modern"|"thermal" }) {
  const [format,setFormat]=useState(initialFormat);
  const [width,setWidth]=useState(data.settings.thermalWidth);
  const [saving,setSaving]=useState(false);
  useEffect(()=>{
    const title=document.title;document.title=data.reference;
    return ()=>{document.title=title;};
  },[data.reference]);
  async function download() {
    setSaving(true);
    try {const {downloadInvoice}=await import("./invoice-pdf");await downloadInvoice(data,format,Number(width));}
    catch {toast.error("Could not download the invoice.");}
    finally {setSaving(false);}
  }
  async function print() {
    if(format!=="modern"||data.pricingTier!=="warranty"){
      window.print();
      return;
    }
    const preview=window.open("about:blank","_blank");
    if(!preview){toast.error("Allow a new tab or download the A4 PDF to print the warranty invoice.");return;}
    preview.opener=null;
    setSaving(true);
    try {
      const {buildSalesInvoicePdf}=await import("./sales-invoice-pdf");
      const pdf=await buildSalesInvoicePdf(data);
      pdf.autoPrint();
      const url=URL.createObjectURL(pdf.output("blob"));
      preview.location.replace(url);
      window.setTimeout(()=>URL.revokeObjectURL(url),300000);
    } catch {
      preview.close();
      toast.error("Could not prepare the warranty invoice for printing.");
    } finally {setSaving(false);}
  }
  return <>
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      <Button variant={format==="modern"?"secondary":"outline"} aria-pressed={format==="modern"} onClick={()=>setFormat("modern")}>A4 invoice</Button>
      <Button variant={format==="thermal"?"secondary":"outline"} aria-pressed={format==="thermal"} onClick={()=>setFormat("thermal")}>Thermal receipt</Button>
      {format==="thermal"&&<div className="w-24">
        <CatalogSelect label="Paper width" value={width} onChange={setWidth} items={[{value:"58",label:"58 mm"},{value:"80",label:"80 mm"}]}/>
      </div>}
      <Button onClick={print} disabled={saving}><Printer/>{format==="modern"?"Print invoice":"Print receipt"}</Button>
      <Button variant="outline" disabled={saving} onClick={download}><Download/>{saving?"Preparing…":"Download PDF"}</Button>
    </div>
    {format==="modern"&&data.salesInvoice&&(data.settings.paymentTerms||(data.pricingTier==="warranty"&&data.settings.warranty))&&<p className="text-sm text-muted-foreground print:hidden">Print on A4 with two-sided printing and long-edge binding to place the terms on the reverse.</p>}
    <style media="print">{format==="modern"?"@page { size: A4; margin: 10mm; }":"@page { margin: 0; }"}</style>
    <article className={format==="modern"?styles.modern:`${styles.paper} ${width==="58"?styles.narrow:""}`}>{format==="thermal"?(thermalChildren??children):children}</article>
  </>;
}
