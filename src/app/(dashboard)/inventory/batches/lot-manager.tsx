"use client";

import { useState,useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ReportDatePicker } from "@/components/ui/report-date-picker";
import { SearchInput } from "@/components/ui/search-input";
import { localDay } from "@/lib/business-period";
import type { Batch } from "@/lib/inventory/ledger-types";
import { publishWorkspaceChange } from "@/lib/workspace-sync";
import { CatalogSelect } from "../medicines/catalog-fields";
import { ActionLink,Field,inputStyle,LedgerTable,panelStyle } from "../_ledger/ui";
import { changeLots } from "./lot-actions";

type Lot=Batch&{stockVersion:string};
type Option={value:string;label:string};
const expiryLabel=(lot:Lot)=>lot.expires_on+(lot.expires_time?` ${lot.expires_time.slice(0,5)} PKT`:"");

export function LotManager({lots,warehouses,canEdit,canTransfer}:{
  lots:Lot[];warehouses:Option[];canEdit:boolean;canTransfer:boolean;
}) {
  const router=useRouter();
  const [query,setQuery]=useState("");
  const [checked,setChecked]=useState<string[]>([]);
  const [operation,setOperation]=useState("");
  const [destination,setDestination]=useState("");
  const [confirmed,setConfirmed]=useState(false);
  const [pending,start]=useTransition();
  const selected=lots.filter(lot=>checked.includes(lot.id));
  const visible=lots.filter(lot=>[lot.medicine,lot.sku,lot.lot_number].some(value=>value.toLowerCase().includes(query.trim().toLowerCase())));
  const first=selected[0];
  const destinations=first?lots.filter(lot=>lot.medicine_id===first.medicine_id&&lot.held===first.held&&!checked.includes(lot.id)): [];
  const mergeLot=destinations.find(lot=>lot.id===destination);
  const hasDifferentExpiry=!!mergeLot&&selected.some(lot=>lot.expiry_cutoff!==mergeLot.expiry_cutoff);
  const laterExpiry=!!mergeLot&&selected.some(lot=>Date.parse(mergeLot.expiry_cutoff)>Date.parse(lot.expiry_cutoff));
  const sameMedicine=selected.every(lot=>lot.medicine_id===first?.medicine_id&&lot.held===first?.held);
  const movementBlocked=!!operation&&operation!=="expiry"&&selected.some(lot=>Number(lot.in_transit)>0||Number(lot.physical)<=0);

  function selectLots(ids:string[]) {
    setChecked(ids);
    setDestination("");
    setConfirmed(false);
  }

  return <div className="space-y-4">
    <SearchInput placeholder="Search by medicine, SKU or lot" value={query} onChange={event=>setQuery(event.target.value)}/>
    {(canEdit||canTransfer)&&visible.length>0&&<label className="flex items-center gap-2 text-sm">
      <Checkbox checked={visible.every(lot=>checked.includes(lot.id))?true:visible.some(lot=>checked.includes(lot.id))?"indeterminate":false}
        onCheckedChange={value=>selectLots(value===true?[...new Set([...checked,...visible.map(lot=>lot.id)])]:checked.filter(id=>!visible.some(lot=>lot.id===id)))}/>
      Select all matching lots
    </label>}
    {selected.length>0&&<form className={panelStyle} onSubmit={event=>{
      event.preventDefault();
      const data=new FormData(event.currentTarget);
      const targets=selected.map(({id,version,stockVersion})=>({id,version,stockVersion}));
      start(async()=>{
        try{
          const result=await changeLots({operation,targets,
            ...(operation==="expiry"?{expiresOn:data.get("expiresOn"),expiresTime:data.get("expiresTime")||null}:
              operation==="warehouse"?{warehouseId:destination}:
                {lotId:destination,lotVersion:mergeLot?.version,expiryChoice:confirmed?"destination":null})});
          if(result.error){toast.error(result.error);return;}
          publishWorkspaceChange();
          selectLots([]);
          setOperation("");
          router.refresh();
          toast.success("Lot changes saved.");
        }catch{toast.error("Could not confirm the change. Reload Lot Management before retrying.");}
      });
    }}>
      <fieldset disabled={pending} className="grid gap-3">
        <div>
          <h2 className="font-semibold">{selected.length} selected {selected.length===1?"lot":"lots"}</h2>
          <p className="text-sm text-muted-foreground">Movement uses all on-hand units of each selected lot. Moves are recorded as completed warehouse relocations or lot merges.</p>
          <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {selected.map(lot=><li key={lot.id}>{lot.lot_number} ({lot.physical} on hand)</li>)}
          </ul>
        </div>
        <Field label="Action"><CatalogSelect label="Lot action" value={operation} placeholder="Choose an action"
          onChange={value=>{setOperation(value);setDestination("");setConfirmed(false);}}
          items={[...(canEdit?[{value:"expiry",label:"Assign expiry to selected lots"},{value:"merge",label:"Move stock into another lot"}]:[]),
            ...(canTransfer?[{value:"warehouse",label:"Move whole lots to another warehouse"}]:[])]}/></Field>
        {operation==="expiry"&&<div className="grid gap-3 sm:grid-cols-2">
          <Field label="New expiry date (PKT)"><ReportDatePicker name="expiresOn" label="New expiry date" initial="" minDate={localDay()}/></Field>
          <Field label="Expiry time (PKT, optional)"><input className={inputStyle} name="expiresTime" type="time"/></Field>
        </div>}
        {operation==="warehouse"&&<Field label="Destination warehouse">
          <CatalogSelect label="Destination warehouse" value={destination} onChange={setDestination}
            placeholder="Choose an active warehouse" items={warehouses}/>
        </Field>}
        {operation==="merge"&&<Field label="Destination lot">
          <CatalogSelect label="Destination lot" value={destination} onChange={value=>{setDestination(value);setConfirmed(false);}}
            placeholder="Choose a lot for the same medicine" disabled={!sameMedicine}
            items={destinations.map(lot=>({value:lot.id,label:`${lot.lot_number} · expiry ${expiryLabel(lot)}`}))}/>
        </Field>}
        {operation==="merge"&&!sameMedicine&&<p className="text-sm text-destructive">Select lots with the same medicine and hold status.</p>}
        {operation==="merge"&&mergeLot&&<div className="rounded-lg border p-3 text-sm">
          <p>The moved units will use {mergeLot.lot_number}&apos;s expiry ({expiryLabel(mergeLot)}) and selling price. Original receipt costs and current warehouses are retained.</p>
          <ul className="mt-2 text-muted-foreground">{selected.map(lot=><li key={lot.id}>{lot.lot_number} · expiry {expiryLabel(lot)}</li>)}</ul>
          {laterExpiry?<p className="mt-2 text-destructive">Choose a destination with an equal or earlier expiry.</p>:
            hasDifferentExpiry&&<label className="mt-2 flex items-center gap-2"><Checkbox checked={confirmed}
              onCheckedChange={value=>setConfirmed(value===true)}/> Use the destination expiry for the moved stock</label>}
        </div>}
        {movementBlocked&&<p className="text-sm text-destructive">Each lot needs on-hand stock and zero units in transit.</p>}
        <div><Button type="submit" disabled={!operation||selected.length>100||movementBlocked||
          (operation==="warehouse"&&!destination)||(operation==="merge"&&(!mergeLot||!sameMedicine||laterExpiry||(hasDifferentExpiry&&!confirmed)))}>
          {pending?"Saving…":"Apply to selected lots"}
        </Button></div>
      </fieldset>
    </form>}
    <LedgerTable title="Manufacturer lots" columns={["Select","Lot","Medicine","Expiry (PKT)","On hand","Saleable","In transit","Actions"]}
      rows={visible.map(lot=>[
        (canEdit||canTransfer)&&<Checkbox key="select" aria-label={`Select ${lot.lot_number}`} checked={checked.includes(lot.id)}
          onCheckedChange={value=>selectLots(value===true?[...checked,lot.id]:checked.filter(id=>id!==lot.id))}/>,
        lot.lot_number,`${lot.medicine} · ${lot.sku}`,expiryLabel(lot),lot.physical,lot.saleable,lot.in_transit,
        canEdit&&<div key="actions" className="flex gap-2"><ActionLink href={`/inventory/expiry/${lot.id}`}>Details</ActionLink>
          <ActionLink href={`/inventory/expiry/${lot.id}/edit`}>Edit lot</ActionLink></div>,
      ])}/>
  </div>;
}
