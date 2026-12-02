"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PrintInvoice({label="Print invoice"}:{label?:string} = {}) {
  return <Button variant="outline" className="print:hidden" onClick={()=>window.print()}><Printer /> {label}</Button>;
}
