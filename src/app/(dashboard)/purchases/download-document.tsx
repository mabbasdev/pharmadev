"use client";

import { useState } from "react";
import { Download, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { InvoiceData } from "@/lib/inventory/invoices";
import { openInvoicePrint } from "../sales/print-invoice";

export function DownloadPurchaseDocument({data}:{data:InvoiceData}){
  const [pending,setPending]=useState(false);
  const [error,setError]=useState(false);
  async function run(action:"download"|"print"){
    setPending(true);setError(false);
    try {
      if(action==="print")await openInvoicePrint(data,"modern",80);
      else {
        const {downloadInvoice}=await import("../sales/invoice-pdf");
        await downloadInvoice(data,"modern",80);
      }
    }catch{
      setError(true);
    }finally{
      setPending(false);
    }
  }
  return <><Button type="button" variant="outline" disabled={pending} onClick={()=>run("download")}><Download/>{pending?"Preparing PDF…":`Download ${data.documentLabel?.toLowerCase()||"document"} PDF`}</Button>
  <Button type="button" variant="outline" disabled={pending} onClick={()=>run("print")}><Printer/>Print document</Button>
  {error&&<span role="alert" className="self-center text-sm text-destructive">Could not open the PDF. To print, allow the new tab and try again.</span>}</>;
}
