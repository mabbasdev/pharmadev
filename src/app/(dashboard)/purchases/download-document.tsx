"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { InvoiceData } from "@/lib/inventory/invoices";

export function DownloadPurchaseDocument({data}:{data:InvoiceData}){
  const [pending,setPending]=useState(false);
  const [error,setError]=useState(false);
  return <><Button type="button" variant="outline" disabled={pending} onClick={async()=>{
    setPending(true);setError(false);
    try {
      const {downloadInvoice}=await import("../sales/invoice-pdf");
      await downloadInvoice(data,"modern",80);
    }catch{
      setError(true);
    }finally{
      setPending(false);
    }
  }}><Download/>{pending?"Preparing PDF…":`Download ${data.documentLabel?.toLowerCase()||"document"} PDF`}</Button>
  {error&&<span role="alert" className="self-center text-sm text-destructive">The PDF could not be downloaded.</span>}</>;
}
