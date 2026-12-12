"use client";

import { useId,useState } from "react";
import { AreaChart,Area,CartesianGrid,ResponsiveContainer,Tooltip,XAxis,YAxis } from "recharts";
import { useCurrencyFormatter } from "@/components/providers/ProjectSettings";
import { PeriodFilter } from "@/components/ui/period-filter";
import type { TimeRange } from "@/lib/business-period";
import type { ChartPoint } from "@/lib/reporting/data";
import { cn } from "@/lib/utils";

const compactAmount=new Intl.NumberFormat("en",{notation:"compact",maximumFractionDigits:1});

const series=[
  {key:"sales",label:"Sales before refunds",color:"#2563eb"},
  {key:"purchases",label:"Net purchases",color:"#b47412"},
  {key:"revenue",label:"Revenue after refunds",color:"#15946b"},
] as const;
type Series=typeof series[number]["key"];

export default function SalesChart({data,range,showPurchases=true}:{data:ChartPoint[]|null;range:TimeRange;showPurchases?:boolean}) {
  const formatCurrency=useCurrencyFormatter(),id=useId();
  const [hidden,setHidden]=useState<Series[]>([]);
  const visible=series.filter(s=>s.key!=="purchases"||showPurchases);
  const total=(key:Series)=>data?.reduce((sum,point)=>sum+point[key],0)??0;
  return <section className="min-w-0 space-y-5 rounded-xl border bg-card p-4 sm:p-6" aria-label="Sales, purchases and revenue trend">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><h2 className="text-lg font-bold">Sales & Purchase Overview</h2>
        <p className="text-sm text-muted-foreground">Posted activity · {range.from} to {range.to} · PKT</p></div>
      <PeriodFilter key={`${range.key}:${range.from}:${range.to}`} range={range} path="/dashboard" showAll={false}/>
    </div>
    <div className="flex flex-wrap gap-2">
      {visible.map(item=><button key={item.key} type="button" aria-pressed={!hidden.includes(item.key)}
        onClick={()=>setHidden(current=>current.includes(item.key)?current.filter(key=>key!==item.key):[...current,item.key])}
        className={cn("flex max-w-full flex-wrap items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-colors hover:bg-muted",hidden.includes(item.key)?"opacity-55":"bg-background")}>
        <span className="size-2 rounded-full" style={{background:item.color}}/><span>{item.label}</span>
        {data&&<strong>{formatCurrency(total(item.key))}</strong>}
      </button>)}
    </div>
    {!data?<p className="text-sm text-muted-foreground">Chart data is unavailable.</p>:<div className="h-72 min-w-0 sm:h-96">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{top:10,right:15,left:2,bottom:4}}>
          <defs>{visible.map(item=><linearGradient key={item.key} id={id+item.key} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={item.color} stopOpacity={.26}/><stop offset="100%" stopColor={item.color} stopOpacity={0}/>
          </linearGradient>)}</defs>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 4" vertical={false}/>
          <XAxis dataKey="period" tick={{fontSize:11,fill:"var(--muted-foreground)"}} minTickGap={12} tickLine={false} axisLine={false}/>
          <YAxis width={54} tick={{fontSize:11,fill:"var(--muted-foreground)"}} tickLine={false} axisLine={false} tickFormatter={value=>compactAmount.format(Number(value))}/>
          <Tooltip formatter={(value)=>formatCurrency(Number(value))} contentStyle={{background:"var(--card)",borderColor:"var(--border)",borderRadius:10,color:"var(--foreground)"}}/>
          {visible.map(item=><Area key={item.key} dataKey={item.key} name={item.label} hide={hidden.includes(item.key)}
            type="monotone" strokeWidth={2} stroke={item.color} fill={`url(#${id+item.key})`} isAnimationActive={false}/>)}
        </AreaChart>
      </ResponsiveContainer>
    </div>}
  </section>;
}
