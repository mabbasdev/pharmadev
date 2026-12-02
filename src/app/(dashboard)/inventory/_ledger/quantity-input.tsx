"use client";

import { useId, useState } from "react";
import { Calculator } from "lucide-react";
import { Button } from "@/components/ui/button";
import { inputStyle } from "./ui";

export function QuantityInput({name,initial=1,min=1,max=1000000,label="Quantity (individual units)",onCountChange}:{
  name:string;initial?:number;min?:number;max?:number;label?:string;onCountChange?:(quantity:number)=>void;
}) {
  const id=useId();
  const [count,setCount]=useState(String(initial));
  const [boxes,setBoxes]=useState("");
  const [perBox,setPerBox]=useState("");
  const [loose,setLoose]=useState("0");
  const total=Number(boxes)*Number(perBox)+Number(loose);
  const valid=[boxes,perBox,loose].every(n=>/^\d+$/.test(n)) && Number(perBox)>0 && Number.isSafeInteger(total) && total>=min && total<=max;
  function change(value:string){ setCount(value); onCountChange?.(value==="" ? NaN : Number(value)); }
  return <div className="grid min-w-0 gap-2 text-sm font-medium">
    <label htmlFor={id}>{label}</label>
    <input id={id} className={inputStyle} name={name} type="number" inputMode="numeric" min={min} max={max} step={1} required value={count} onChange={e=>change(e.target.value)}/>
    <details className="rounded-lg text-xs text-muted-foreground">
      <summary className="inline-flex cursor-pointer items-center gap-1.5 rounded px-1 py-0.5 hover:text-primary"><Calculator className="size-3.5" aria-hidden/> Convert boxes</summary>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {([{text:"Boxes",value:boxes,change:setBoxes},{text:"Units per box",value:perBox,change:setPerBox},{text:"Loose units",value:loose,change:setLoose}]).map(k=>
          <label key={k.text} className="grid min-w-0 gap-1">{k.text}<input className={inputStyle} inputMode="numeric" value={k.value} onChange={e=>k.change(e.target.value)} /></label>)}
      </div>
      <Button className="mt-2" type="button" variant="outline" size="sm" disabled={!valid} onClick={()=>change(String(total))}>Use {valid ? total : "total"} units</Button>
    </details>
  </div>;
}
