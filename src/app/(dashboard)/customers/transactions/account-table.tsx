"use client";
import { useState,useTransition } from "react";
import { Columns3,Download,MoreHorizontal,ReceiptText,UserRound } from "lucide-react";
import Link from "@/components/ui/feature-link";
import { Button } from "@/components/ui/button";
import { DropdownMenu,DropdownMenuTrigger,DropdownMenuContent,DropdownMenuItem,DropdownMenuCheckboxItem } from "@/components/ui/dropdown-menu";
import { accountTable } from "@/lib/reporting/format";
import type { AccountRow } from "@/lib/reporting/data";
import { LedgerTable,tableTheme } from "../../inventory/_ledger/ui";
import { popupItem,popupSurface } from "../../inventory/medicines/catalog-fields";
import motion from "../../inventory/medicines/catalog-motion.module.css";
import { saveTransactionColumns } from "../account-actions";

export function AccountTable({rows,hiddenColumns,query}:{rows:AccountRow[];hiddenColumns:string[];query:string}) {
  const [hidden,setHidden]=useState(hiddenColumns);
  const [pending,start]=useTransition();
  const [error,setError]=useState("");
  const table=accountTable(rows,true);
  const shown=table.columns.filter(column=>!hidden.includes(column));
  return <div className="space-y-2">
    <div className="flex justify-end">
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="outline"><Columns3/>Columns</Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className={`min-w-52 ${popupSurface} ${motion.popup}`}>
          {table.columns.map(column=><DropdownMenuCheckboxItem key={column} checked={!hidden.includes(column)} disabled={pending||(!hidden.includes(column)&&shown.length===1)}
            onSelect={event=>event.preventDefault()} className={popupItem}
            onCheckedChange={checked=>{const next=checked?hidden.filter(value=>value!==column):[...hidden,column];start(async()=>{
              try{const message=await saveTransactionColumns(next);if(!message)setHidden(next);setError(message??"");}
              catch{setError("Could not save columns.");}
            });}}>{column}</DropdownMenuCheckboxItem>)}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    <LedgerTable title="Customer transactions" columns={[...shown,"Actions"]} rows={table.rows.map((line,i)=>{
      const params=new URLSearchParams(query);params.set("entry",rows[i].entry_id);
      const file=`/reports/customers/download?${params}`;
      return [...line.filter((_,index)=>!hidden.includes(table.columns[index])).map(value=>value??"—"),
        <DropdownMenu key={rows[i].entry_id}><DropdownMenuTrigger asChild><Button variant="ghost" aria-label={`Actions for ${rows[i].reference}`} className={tableTheme.trigger}><MoreHorizontal/></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className={`${popupSurface} ${motion.popup}`}>
            <DropdownMenuItem asChild className={popupItem}><Link href={`/sales/all/${rows[i].sale_id}`}><ReceiptText className="mr-2 size-4"/>View invoice or collect payment</Link></DropdownMenuItem>
            <DropdownMenuItem asChild className={popupItem}><Link href={`/customers/all/${rows[i].customer_id}`}><UserRound className="mr-2 size-4"/>Customer profile</Link></DropdownMenuItem>
            <DropdownMenuItem asChild className={popupItem}><a href={file+"&format=pdf"} download><Download className="mr-2 size-4"/>Transaction PDF</a></DropdownMenuItem>
            <DropdownMenuItem asChild className={popupItem}><a href={file+"&format=xlsx"} download><Download className="mr-2 size-4"/>Transaction Excel</a></DropdownMenuItem>
          </DropdownMenuContent></DropdownMenu>];
    })}/>
  </div>;
}
