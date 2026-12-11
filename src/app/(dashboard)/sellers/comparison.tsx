"use client";

import { Bar,BarChart,CartesianGrid,ResponsiveContainer,Tooltip,XAxis,YAxis } from "recharts";
import { useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { formatCurrency } from "@/lib/utils";
import type { SellerMetric } from "@/lib/sellers/data";

const measures=[["net","Net revenue"],["revenue","Sales revenue"],["credits","Return credits"],["sales","Sales count"],["returns","Returns count"]] as const;

export function SellerComparison({rows,compare}:{rows:SellerMetric[];compare:boolean}){
  const [hidden,setHidden]=useState<string[]>([]);
  const [measure,setMeasure]=useState<(typeof measures)[number][0]>("net");
  if(!rows.length)return <p className="text-sm text-muted-foreground">No sales activity in this period.</p>;
  const people=Array.from(new Map(rows.map(row=>[row.operator,row.name])));
  const currencies=[...new Set(rows.map(row=>row.currency))];
  return <div className="space-y-4">
    <div className="flex flex-wrap gap-2" aria-label="Chart metric">
      {measures.map(([key,label])=><button type="button" key={key} aria-pressed={measure===key}
        className={`rounded-lg border px-3 py-1.5 text-sm ${measure===key?"border-primary/50 bg-primary/10 font-semibold text-primary":"hover:bg-muted"}`}
        onClick={()=>setMeasure(key)}>{label}</button>)}
    </div>
    {compare&&<div className="flex flex-wrap gap-x-4 gap-y-2">
      {people.map(([id,name])=><label key={id} className="flex items-center gap-2 text-sm">
        <Checkbox checked={!hidden.includes(id)} onCheckedChange={checked=>setHidden(prev=>checked?prev.filter(v=>v!==id):[...prev,id])}/>{name}
      </label>)}
    </div>}
    {currencies.map(currency=>{
      const visible=rows.filter(row=>row.currency===currency&&!hidden.includes(row.operator));
      const max=Math.max(1,...visible.map(row=>Math.abs(Number(row[measure]))));
      return <div key={currency} className="space-y-2 rounded-xl border bg-background/50 p-4">
        <h3 className="text-xs font-semibold text-muted-foreground">{measures.find(([key])=>key===measure)?.[1]} · {currency}</h3>
        {visible.map(row=>{
          const value=Number(row[measure]);
          return <div className="grid grid-cols-[minmax(5rem,1fr)_minmax(2rem,2fr)_auto] items-center gap-2 text-sm" key={row.operator}>
            <span className="break-words">{row.name}</span><span aria-hidden className="h-2 overflow-hidden rounded-full bg-muted">
              <span className={`block h-full rounded-full ${value<0?"bg-destructive":"bg-primary"}`} style={{width:`${Math.abs(value)/max*100}%`}}/>
            </span><span className="text-right font-medium tabular-nums">{measure==="sales"||measure==="returns"?value:formatCurrency(row[measure],currency)}</span>
          </div>;
        })}
        {!visible.length&&<p className="text-sm text-muted-foreground">Select a seller to see their activity.</p>}
      </div>;
    })}
  </div>;
}

export function SellerTrendChart({rows,hourly}:{hourly:boolean;rows:{currency:string;period:string;net:string}[]}){
  return <div className="space-y-3">
    {[...new Set(rows.map(row=>row.currency))].map(currency=><div key={currency} className="rounded-xl border p-4">
      <h3 className="mb-3 text-sm font-semibold">Net revenue by posting period · {currency}</h3>
      <div className="h-56 w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart accessibilityLayer data={rows.filter(row=>row.currency===currency).map(row=>({
            period:hourly?row.period.slice(11):row.period.slice(0,10),
            net:Number(row.net),
          }))}>
            <CartesianGrid vertical={false} stroke="var(--border)"/>
            <XAxis dataKey="period" tick={{fontSize:11,fill:"var(--muted-foreground)"}} minTickGap={20}/>
            <YAxis tick={{fontSize:11,fill:"var(--muted-foreground)"}} width={55}/>
            <Tooltip formatter={value=>formatCurrency(Number(value),currency)} contentStyle={{background:"var(--card)",color:"var(--card-foreground)",borderColor:"var(--border)"}}/>
            <Bar name="Net revenue" dataKey="net" fill="var(--primary)" radius={[4,4,0,0]}/>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>)}
  </div>;
}
