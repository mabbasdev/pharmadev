"use client";

import { Bar,BarChart,CartesianGrid,Cell,ResponsiveContainer,Tooltip,XAxis,YAxis } from "recharts";
import { useState,useSyncExternalStore } from "react";
import { ChevronDown,Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu,DropdownMenuCheckboxItem,DropdownMenuContent,DropdownMenuItem,DropdownMenuLabel,DropdownMenuSeparator,DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { CatalogSelect,popupItem,popupSurface } from "../inventory/medicines/catalog-fields";
import { PeriodFilter } from "@/components/ui/period-filter";
import type { TimeRange } from "@/lib/business-period";
import { formatCurrency,cn } from "@/lib/utils";
import type { SellerMetric,SellerTrend } from "@/lib/sellers/data";

const entities=[
  {key:"sales",name:"Sales",axis:"count",color:"#4f9bf5"},
  {key:"returns",name:"Returns",axis:"count",color:"#e79652"},
  {key:"net",name:"Net revenue",axis:"money",color:"#5bba90"},
] as const;
const sellerColors=["#c4b5fd","#f9a8d4","#fde047","#67e8f9","#bef264","#fdba74","#e879f9","#a5b4fc"];
const compact=new Intl.NumberFormat("en",{notation:"compact",maximumFractionDigits:1});
const reducedMotion="(prefers-reduced-motion: reduce)";
function subscribe(listener:()=>void){
  const query=window.matchMedia(reducedMotion);
  query.addEventListener("change",listener);
  return ()=>query.removeEventListener("change",listener);
}
const readMotion=()=>window.matchMedia(reducedMotion).matches;

export function SellerPerformance({rows,people=[],trend,hourly=false,range,path,initialSellers,initialHidden=[]}:{
  range:TimeRange;path:string;initialSellers?:string[];initialHidden?:string[];rows:SellerMetric[];people?:{id:string;name:string}[];trend?:SellerTrend[];hourly?:boolean;
}){
  const comparing=trend===undefined;
  const [selected,setSelected]=useState<string[]|null>(initialSellers??null);
  const [hidden,setHidden]=useState<string[]>(initialHidden);
  const [currencyChoice,setCurrencyChoice]=useState("");
  const reduceMotion=useSyncExternalStore(subscribe,readMotion,()=>true);
  const currencies=[...new Set((trend??rows).map(row=>row.currency))];
  const currency=currencies.includes(currencyChoice)?currencyChoice:currencies[0];
  const roster=[...new Map([...people.map(p=>[p.id,p.name] as const),...rows.map(r=>[r.operator,r.name] as const)]).entries()];
  const selection=selected?selected.filter(id=>roster.some(([candidate])=>candidate===id)):roster.map(([id])=>id);
  const active=entities.filter(entity=>!hidden.includes(entity.key));
  const values=rows.filter(row=>row.currency===currency);
  const graph=comparing?roster.filter(([id])=>selection.includes(id)).map(([id,label])=>{
    const row=values.find(metric=>metric.operator===id);
    return {id,label,sales:row?.sales??0,returns:row?.returns??0,net:Number(row?.net??0)};
  }):trend.filter(row=>row.currency===currency).map(row=>({
    id:row.period,label:hourly?row.period.slice(11):row.period.slice(5,10)=== "01-01"?row.period.slice(0,4):row.period.slice(0,10),
    sales:row.sales,returns:row.returns,net:Number(row.net),
  }));
  const money=active.some(metric=>metric.axis==="money"),count=active.some(metric=>metric.axis==="count");
  const show=!!currency&&graph.length>0&&active.length>0;

  return <div className="min-w-0 space-y-4">
    <PeriodFilter key={`${range.key}:${range.from}:${range.to}`} path={path} range={range} extra={{
      ...(selected!==null&&comparing?{people:selection.join(",")}:{}) ,...(hidden.length?{hiddenMetrics:hidden.join(",")}:{})
    }}/>
    <div className="flex flex-wrap items-center gap-2">
      {comparing&&<DropdownMenu>
        <DropdownMenuTrigger asChild><Button type="button" variant="outline" className="w-full min-w-0 max-w-full justify-start sm:w-auto"><Users/>
          <span className="truncate">{selection.length===roster.length?"All sellers":selection.length===1?roster.find(([id])=>id===selection[0])?.[1]??"1 seller":`${selection.length} sellers selected`}</span><ChevronDown/>
        </Button></DropdownMenuTrigger>
        <DropdownMenuContent align="start" className={`${popupSurface} max-h-72 w-64 max-w-[calc(100vw-1.5rem)] overflow-y-auto`}>
          <DropdownMenuLabel>Compare sellers</DropdownMenuLabel>
          <DropdownMenuItem className={popupItem} onSelect={event=>{event.preventDefault();setSelected(null);}}>Select all</DropdownMenuItem>
          <DropdownMenuItem className={popupItem} onSelect={event=>{event.preventDefault();setSelected([]);}}>Clear selection</DropdownMenuItem>
          <DropdownMenuSeparator/>
          {roster.map(([id,name],index)=><DropdownMenuCheckboxItem key={id} className={popupItem} checked={selection.includes(id)}
            onSelect={event=>event.preventDefault()} onCheckedChange={checked=>setSelected(checked?[...selection,id]:selection.filter(value=>value!==id))}>
            <span aria-hidden className="mr-2 inline-block size-2.5 shrink-0 rounded-full" style={{backgroundColor:sellerColors[index%sellerColors.length]}}/><span className="min-w-0 truncate">{name}</span>
          </DropdownMenuCheckboxItem>)}
        </DropdownMenuContent>
      </DropdownMenu>}
      {currencies.length>1&&<CatalogSelect label="Currency" value={currency} onChange={setCurrencyChoice} items={currencies.map(value=>({value,label:value}))}/>}
      <div className="flex flex-wrap gap-2" aria-label="Chart measures">
        {entities.map(metric=><Button key={metric.key} type="button" size="sm" variant="outline" aria-pressed={!hidden.includes(metric.key)}
          className={cn("gap-2",hidden.includes(metric.key)?"text-muted-foreground":"border-primary/40 bg-primary/10")}
          onClick={()=>setHidden(previous=>previous.includes(metric.key)?previous.filter(value=>value!==metric.key):[...previous,metric.key])}>
          <span aria-hidden className="size-2.5 rounded-full" style={{backgroundColor:metric.color}}/>{metric.name}
        </Button>)}
      </div>
    </div>
    <div className="min-w-0 rounded-xl border bg-background/60">
      {show?<div className="overflow-x-auto px-1 py-3" role="region" aria-label="Sales, returns and net revenue chart" tabIndex={0}>
        <div className="h-72 sm:h-80" style={{minWidth:comparing?Math.max(0,graph.length*78):0}}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={graph} accessibilityLayer barGap={3} barCategoryGap="25%" margin={{top:12,right:8,bottom:10,left:0}}>
              <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 5"/>
              <XAxis dataKey="label" height={37} tickMargin={7} tickLine={false} axisLine={false} minTickGap={14}
                tickFormatter={label=>String(label).length>14?String(label).slice(0,13)+"…":label} tick={{fontSize:11,fill:"var(--muted-foreground)"}}/>
              <YAxis yAxisId="count" hide={!count} allowDecimals={false} width={42} tickLine={false} tickFormatter={value=>compact.format(value)} tick={{fontSize:11,fill:"var(--muted-foreground)"}}/>
              <YAxis yAxisId="money" hide={!money} orientation={count?"right":"left"} width={48} tickLine={false} tickFormatter={value=>compact.format(value)} tick={{fontSize:11,fill:"var(--muted-foreground)"}}/>
              <Tooltip cursor={{fill:"var(--muted)",opacity:.45}} contentStyle={{background:"var(--card)",borderColor:"var(--border)",borderRadius:12}}
                formatter={(value,name)=>name==="Net revenue"?formatCurrency(Number(value),currency):String(value)}/>
              {active.map(metric=><Bar key={metric.key} dataKey={metric.key} name={metric.name} yAxisId={metric.axis}
                fill={metric.color} radius={[5,5,0,0]} maxBarSize={34} isAnimationActive={!reduceMotion} animationDuration={450}>
                {comparing&&graph.map(entry=><Cell key={entry.id} stroke={sellerColors[roster.findIndex(([id])=>id===entry.id)%sellerColors.length]}
                  fill={metric.color} strokeWidth={2}/>)}
              </Bar>)}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>:<p className="p-7 text-center text-sm text-muted-foreground">{!currency?"No sales activity in this period.":!active.length?"Select at least one measure.":"Select a seller to see their performance."}</p>}
      {show&&<p className="border-t px-4 py-2 text-xs text-muted-foreground">Sales and returns are counts. Net revenue is in {currency}, after credits and before tax.{comparing?" Bar fill shows the measure. The outline matches the seller’s color in the selector.":""}</p>}
    </div>
  </div>;
}
