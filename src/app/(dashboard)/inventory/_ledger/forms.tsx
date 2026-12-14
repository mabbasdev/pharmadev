"use client";

import { publishWorkspaceChange } from "@/lib/workspace-sync";
import { ReportDatePicker } from "@/components/ui/report-date-picker";
import { MedicinePicker } from "./medicine-picker";
import { CatalogSelect } from "../medicines/catalog-fields";
import { localDay } from "@/lib/business-period";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { usePathname,useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Batch, Layer, OrderTemplate, PurchaseDraft, Warehouse } from "@/lib/inventory/ledger-types";
import { saveGoodsReceiptDraft, saveInventoryDocument, saveInventoryEntity } from "./actions";
import { QuantityInput } from "./quantity-input";
import { itemTotal } from "@/lib/inventory/group-pricing";
import { formatCurrency } from "@/lib/utils";
import { Field, inputStyle, panelStyle } from "./ui";

type Option = { id: string; name: string; search?:string };
const activeWarehouses = (warehouses: Warehouse[]) => warehouses.filter(w => w.active);
const val = (data: FormData, name: string) => String(data.get(name) ?? "");
const errorBox = (error: string) => error && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>;

export function usePosting() {
  const router = useRouter();
  const pathname = usePathname();
  const request = useRef<string | null>(null);
  const [error,setError] = useState("");
  const [pending,startTransition] = useTransition();
  function submit(run: (id: string) => Promise<{ error?: string; uncertain?: boolean; next: string }>) {
    request.current ??= crypto.randomUUID();
    const id = request.current;
    setError("");
    startTransition(async () => {
      try {
        const result = await run(id);
        if (result.error) { if (!result.uncertain) request.current=null; setError(result.error); return; }
        request.current=null;
        publishWorkspaceChange();
        if(result.next===pathname)router.refresh();
        else router.push(result.next);
      } catch { setError("Could not confirm the save. Retry with the same form values."); }
    });
  }
  return { submit,error,pending };
}

function Options({ options }: { options: Option[] }) {
  return <><option value="">Select an option</option>{options.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</>;
}
function RowsEditor({ medicines, initial, receipt, onRowsChange }: {
  medicines: Option[]; initial?: OrderTemplate["items"]; receipt: boolean; onRowsChange?:()=>void;
}) {
  const [rows,setRows] = useState(() => (initial?.length ? initial : [{ medicineId: "", quantity: 1, unitPrice: null }]).map((entry,index) => ({ ...entry, key: index })));
  const next = useRef(rows.length);
  function refreshTotals(){if(onRowsChange)requestAnimationFrame(onRowsChange);}
  return <div className="space-y-3">
    {rows.map(({ key, medicineId, quantity, unitPrice }) => <div key={key} className="grid gap-3 rounded-xl border border-border bg-background/50 p-3 sm:grid-cols-2 lg:grid-cols-3">
      <Field label="Medicine"><MedicinePicker medicines={medicines} value={medicineId} onChange={value=>{setRows(current=>current.map(row=>row.key===key?{...row,medicineId:value}:row));refreshTotals();}}/></Field>
      <QuantityInput name="quantity" initial={quantity} onCountChange={refreshTotals}/>
      {receipt && <>
        <Field label="Manufacturer lot (optional)"><input className={inputStyle} name="lot" maxLength={80} /></Field>
        <Field label="Expiry date (for manufacturer lots)"><ReportDatePicker name="expiresOn" label="Lot expiry date" initial="" optional/></Field>
        <Field label="Expiry time (PKT, optional)"><input className={inputStyle} name="expiresTime" type="time" /></Field>
        <Field label="Unit cost"><input className={inputStyle} name="unitCost" defaultValue={unitPrice??""} type="number" min={0} step="0.0001" required /></Field>
        <Field label="Batch selling price (optional)"><input className={inputStyle} name="sellingPrice" type="number" min={0} step="0.0001" /></Field>
        <Field label="Lot warranty price (optional)" hint="For a new named lot. Leave blank to use the item default."><input className={inputStyle} name="warrantyPrice" type="number" min="0.0001" step="0.0001" placeholder="Use catalog default for a new lot" /></Field>
      </>}
      {rows.length > 1 && <Button className="justify-self-start" type="button" variant="ghost" onClick={() => {setRows(rows.filter(r => r.key !== key));refreshTotals();}}><Trash2 /> Remove line</Button>}
    </div>)}
    <Button type="button" variant="outline" disabled={rows.length >= 100} onClick={() => {setRows([...rows,{ medicineId: "", quantity: 1, unitPrice: null, key: next.current++ }]);refreshTotals();}}><Plus /> Add item</Button>
  </div>;
}

function readItems(data: FormData) {
  const quantities = data.getAll("quantity");
  return data.getAll("medicineId").map((medicineId,index) => ({ medicineId: String(medicineId), quantity: Number(quantities[index]) }));
}

export function ReceiptForm({ medicines, suppliers, warehouses, templates, order, suggestion, vendorSuggestion, currency }: {
  medicines: Option[]; suppliers: Option[]; warehouses: Warehouse[]; templates: OrderTemplate[]; order?: PurchaseDraft; suggestion:string; vendorSuggestion:string; currency:string;
}) {
  const {submit,error,pending} = usePosting();
  const [template,setTemplate] = useState("");
  const [mode,setMode] = useState("purchase");
  const [source,setSource]=useState("supplier");
  const [customReference,setCustomReference]=useState<string|null>(null);
  const [preview,setPreview]=useState<{template:string;items:ReturnType<typeof readItems>;total:string|null}|null>(null);
  const [paymentAmount,setPaymentAmount]=useState("");
  const receiptForm=useRef<HTMLFormElement>(null);
  function measure(){
    if(!receiptForm.current)return;
    const data=new FormData(receiptForm.current);
    const items=readItems(data);
    const costs=data.getAll("unitCost");
    setPreview({template,items,total:itemTotal(items.map((item,index)=>({...item,unitPrice:String(costs[index]??"")})))});
  }
  const activePreview=preview?.template===template?preview:null;
  const initialItems=order?.remaining??templates.find(t=>t.id===template)?.items??[];
  const items=activePreview?.items??initialItems;
  const totalsByMedicine=new Map<string,number>();
  for(const item of items) totalsByMedicine.set(item.medicineId,(totalsByMedicine.get(item.medicineId)??0)+item.quantity);
  const fullFirst=order&&!order.receipt_count&&totalsByMedicine.size===order.remaining.length
    &&order.remaining.every(item=>totalsByMedicine.get(item.medicineId)===item.quantity);
  const automaticReference=fullFirst?`GR-${order.reference.replace(/^PO[- ]*/i,"")}`
    :mode==="purchase"&&source==="vendor"?vendorSuggestion:suggestion;
  const total=(activePreview?activePreview.total:itemTotal(initialItems))??"0.0000";
  const whole=total.split(".")[0];
  const offerRounded=whole!=="0"&&/[1-9]/.test(total.split(".")[1]);
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const lots = data.getAll("lot"), dates = data.getAll("expiresOn"), times = data.getAll("expiresTime"), costs = data.getAll("unitCost"), prices = data.getAll("sellingPrice"), warrantyPrices = data.getAll("warrantyPrice");
    const entered=val(data,"reference").trim();
    const saveDraft=(event.nativeEvent as SubmitEvent).submitter?.getAttribute("value")==="draft";
    const payload={
      warehouseId:val(data,"warehouseId"),reference:customReference===null?"":entered,
      supplierReference:val(data,"supplierReference").trim()||null,
      payment:mode==="purchase"&&val(data,"paymentAmount")?{amount:val(data,"paymentAmount"),method:val(data,"paymentMethod")}:undefined,
      receivedOn:val(data,"receivedOn"),mode,orderId:order?.id??null,supplierId:val(data,"supplierId")||null,
      vendorName:val(data,"vendorName").trim()||null,
      items:readItems(data).map((item,index)=>({...item,lot:String(lots[index]),expiresOn:String(dates[index])||null,
        expiresTime:String(times[index])||null,unitCost:String(costs[index]),sellingPrice:String(prices[index])||null,warrantyPrice:String(warrantyPrices[index]??"")||null})),
    };
    submit(async id=>{
      const result=saveDraft?await saveGoodsReceiptDraft(id,payload):await saveInventoryDocument("receipt",id,payload);
      return {error:result.error,uncertain:result.uncertain,next:saveDraft?`/purchases/goods-received/drafts/${id}`:`/purchases/goods-received/${id}`};
    });
  }
  return <form ref={receiptForm} className={panelStyle} onSubmit={onSubmit} onChange={measure}><fieldset disabled={pending} className="min-w-0 space-y-4">
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Field label="Warehouse"><CatalogSelect name="warehouseId" label="Warehouse" placeholder="Choose receiving warehouse" items={activeWarehouses(warehouses).map(w=>({value:w.id,label:w.name}))}/></Field>
      {!order&&<Field label="Receipt type"><CatalogSelect label="Receipt type" value={mode} onChange={setMode} items={[{value:"purchase",label:"Supplier receipt"},{value:"opening",label:"New opening balance"}]}/></Field>}
      {mode==="purchase"&&!order&&<Field label="Purchase source"><CatalogSelect label="Purchase source" value={source} onChange={setSource} items={[{value:"supplier",label:"Registered supplier"},{value:"vendor",label:"Third-party vendor"}]}/></Field>}
      {mode==="purchase"&&source==="vendor"&&<Field label="Third-party vendor"><input name="vendorName" className={inputStyle} required minLength={2} maxLength={160}/></Field>}
      {mode === "purchase" && source==="supplier" && (order?<input type="hidden" name="supplierId" value={order.supplier_id}/>:<Field label="Supplier"><CatalogSelect name="supplierId" label="Supplier" placeholder="Choose supplier" items={suppliers.map(s=>({value:s.id,label:s.name}))}/></Field>)}
      <Field label="Goods receipt code" hint="Automatically assigned and editable."><input name="reference" className={inputStyle} value={customReference??automaticReference} onChange={event=>setCustomReference(event.target.value===automaticReference?null:event.target.value)} maxLength={100}/></Field>
      <Field label="Received date (PKT)"><ReportDatePicker name="receivedOn" label="Received date" initial={localDay()}/></Field>
      {mode==="purchase"&&<Field label="Supplier invoice or delivery note (optional)" hint="Enter the number printed on the supplier’s paperwork."><input name="supplierReference" className={inputStyle} placeholder="e.g. INV-481 or DN-182" maxLength={100}/></Field>}
      {!order && templates.length > 0 && <Field label="Saved item list (replaces line entries)"><CatalogSelect label="Saved item list" value={template||"manual"} onChange={setTemplate} items={[{value:"manual",label:"Enter items individually"},...templates.map(t=>({value:t.id,label:t.name}))]}/></Field>}
    </div>
    <p className="text-sm text-muted-foreground">Enter individual units and unit cost. Add a manufacturer lot and its expiry date when you need to record them.</p>
    <RowsEditor key={template} onRowsChange={measure} initial={order?.remaining ?? templates.find(t => t.id === template)?.items} medicines={order?medicines.filter(m=>order.remaining.some(line=>line.medicineId===m.id)):medicines} receipt />
    {mode==="purchase"&&<section className="space-y-3 border-t border-border pt-4">
      <div><h2 className="font-semibold">Payment for this delivery</h2><p className="text-sm text-muted-foreground">Enter any amount paid now. Leave it blank to record the delivery as unpaid.</p></div>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Field label="Amount paid now"><input name="paymentAmount" type="number" min="0" max={total} step="0.0001" className={inputStyle} placeholder="0.00" value={paymentAmount} onChange={event=>setPaymentAmount(event.target.value)}/></Field>
        <Field label="Payment method"><CatalogSelect name="paymentMethod" label="Payment method" defaultValue="Cash" items={["Cash","Bank transfer","Card","Mobile","Other"].map(value=>({value,label:value}))}/></Field>
      </div>
      <p className="font-semibold">Delivery total <span className="tabular-nums">{formatCurrency(total,currency)}</span></p>
      {Number(total)>0&&<div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" onClick={()=>setPaymentAmount(total)}>Exact amount</Button>
        {offerRounded&&<Button type="button" size="sm" variant="outline" onClick={()=>setPaymentAmount(whole)}>Round down to {formatCurrency(whole,currency)}</Button>}
      </div>}
    </section>}
    {errorBox(error)}
    <div className="flex flex-wrap gap-2">
      <Button type="submit" value="post">{pending?"Saving…":"Post receipt"}</Button>
      <Button type="submit" value="draft" variant="outline">Save unreceived draft</Button>
    </div>
  </fieldset></form>;
}

export function StockAdjustmentForm({ warehouses, layers, initialBatch, initialMedicine }: {
  warehouses: Warehouse[]; layers: Layer[]; initialBatch?: string; initialMedicine?: string;
}) {
  const {submit,error,pending} = usePosting();
  const [warehouse,setWarehouse] = useState("");
  const [selection,setSelection] = useState("");
  const [counted,setCounted] = useState("");
  const lines = layers.filter(layer => layer.warehouse_id === warehouse
    && layer.unit_cost !== null && layer.origin_kind === "receipt"
    && (!initialBatch || layer.batch_id === initialBatch) && (!initialMedicine || layer.medicine_id === initialMedicine));
  const chosen = lines.find(layer => layer.id === selection);
  const difference = chosen && /^\d{1,18}$/.test(counted) ? BigInt(counted) - BigInt(chosen.quantity) : null;
  const valid = difference !== null && difference !== BigInt(0) && difference >= BigInt(-1000000) && difference <= BigInt(1000000);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!chosen || !valid) return;
    const data = new FormData(event.currentTarget);
    submit(async id => {
      const result = await saveInventoryDocument("adjustment",id,{
        warehouseId: warehouse, layerId: chosen.id, expectedQuantity: chosen.quantity, countedQuantity: counted,
        reference: val(data,"reference"), reason: val(data,"reason"),
      });
      return {error:result.error,uncertain:"uncertain" in result ? Boolean(result.uncertain) : false,next:`/inventory/adjustments/${id}`};
    });
  }

  return <form className={panelStyle} onSubmit={onSubmit}><fieldset disabled={pending} className="min-w-0 space-y-4">
    <p className="text-sm text-muted-foreground">Use an adjustment to record a physical count against a receipt layer. Receive new stock through Goods Received.</p>
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Warehouse"><select value={warehouse} className={inputStyle} onChange={event => {
        setWarehouse(event.target.value); setSelection(""); setCounted("");
      }} required><Options options={activeWarehouses(warehouses)}/></select></Field>
      <Field label="Lot and receipt layer"><select value={selection} className={inputStyle} onChange={event => {
        setSelection(event.target.value); setCounted("");
      }} required disabled={!lines.length}>
        <Options options={lines.map(layer => ({id:layer.id,name:`${layer.medicine} · ${layer.sku} · ${layer.lot || "Unbatched"} · ${layer.quantity} on hand · ${layer.origin_reference || layer.origin_id.slice(0,8)}`}))}/>
      </select></Field>
      <Field label="Recorded quantity"><input className={inputStyle} readOnly value={chosen?.quantity ?? ""} /></Field>
      <Field label="Physically counted quantity"><input className={inputStyle} inputMode="numeric" pattern="[0-9]{1,18}"
        maxLength={18} value={counted} onChange={event => setCounted(event.target.value)} disabled={!chosen} required /></Field>
      <Field label="Reference"><input name="reference" className={inputStyle} maxLength={100} placeholder="Assigned when blank" /></Field>
      <Field label="Reason for the discrepancy"><input name="reason" className={inputStyle} required minLength={3} maxLength={500}/></Field>
    </div>
    {warehouse && !lines.length && <p className="text-sm text-muted-foreground">No documented receipt layers are available for this selection.</p>}
    {difference !== null && <p role="status" className="text-sm">{
      difference === BigInt(0) ? "The count matches the recorded quantity." :
        valid ? `Stock change: ${difference > BigInt(0) ? "+" : ""}${difference.toLocaleString()} units` :
          "A correction can change at most 1,000,000 units."
    }</p>}
    {errorBox(error)}<Button disabled={!chosen || !valid} type="submit">{pending ? "Posting…" : "Post adjustment"}</Button>
  </fieldset></form>;
}

export function ReceiveTransfer({ id }: { id: string }) {
  const {submit,error,pending} = usePosting();
  return <div className="space-y-3">
    {errorBox(error)}
    <Button disabled={pending} onClick={() => submit(async key => {
      const result=await saveInventoryDocument("transfer_receipt",key,{dispatchId:id,reference:`Receiving ${id.slice(0,8)}`});
      return {error:result.error,uncertain:"uncertain" in result ? Boolean(result.uncertain) : false,next:`/inventory/transfers/${key}`};
    })}>{pending ? "Posting…" : "Confirm warehouse receipt"}</Button>
    <details className="rounded-lg border border-border p-3">
      <summary className="cursor-pointer text-sm font-medium">Return shipment to source</summary>
      <form className="mt-3 space-y-3" onSubmit={event=>{
        event.preventDefault();
        const data=new FormData(event.currentTarget);
        submit(async key=>{
          const result=await saveInventoryDocument("transfer_return",key,{dispatchId:id,reference:`Returned ${id.slice(0,8)}`,reason:val(data,"reason")});
          return {error:result.error,uncertain:"uncertain" in result ? Boolean(result.uncertain) : false,next:`/inventory/transfers/${key}`};
        });
      }}>
        <p className="text-sm text-muted-foreground">Confirm only when all dispatched units are physically back at the source warehouse.</p>
        <Field label="Return reason"><input name="reason" className={inputStyle} required minLength={3} maxLength={500}/></Field>
        <Button variant="outline" disabled={pending} type="submit">Confirm return to source</Button>
      </form>
    </details>
  </div>;
}

export function EntityForm({ kind, batch, warehouse, template, medicines = [] }: {
  kind: "batch" | "warehouse" | "template"; batch?: Batch; warehouse?: Warehouse; template?: OrderTemplate; medicines?: Option[];
}) {
  const {submit,error,pending} = usePosting();
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const old = batch ?? warehouse ?? template;
    submit(async id => {
      const key = old?.id ?? id;
      const payload = kind==="batch" ? {
        sellingPrice:val(data,"sellingPrice") || null, warrantyPrice:val(data,"warrantyPrice")||null, held: data.has("held"), notes:val(data,"notes"), lotNumber:val(data,"lotNumber"), version:batch?.version, expiresOn:val(data,"expiresOn"),expiresTime:val(data,"expiresTime")||null,
      } : kind==="warehouse" ? {
        version:warehouse?.version ?? null, code:val(data,"code"), name:val(data,"name"), location:val(data,"location"), active:data.has("active"),
      } : {
        version:template?.version ?? null, name:val(data,"name"), items:readItems(data),
      };
      const result = await saveInventoryEntity(kind,key,payload);
      return {error:result.error,uncertain:"uncertain" in result ? Boolean(result.uncertain) : false,next:kind==="template" ? "/inventory/templates" : `/inventory/${kind==="batch" ? "expiry" : "warehouses"}/${key}`};
    });
  }
  return <form className={panelStyle} onSubmit={onSubmit}><fieldset disabled={pending} className="min-w-0 space-y-4">
    {kind==="batch" ? <>
      <Field label="Lot number"><input name="lotNumber" className={inputStyle} defaultValue={batch?.lot_number} maxLength={80} required/></Field>
      <Field label="Expiry date (PKT)"><ReportDatePicker name="expiresOn" label="Expiry date" initial={batch?.expires_on??localDay()} minDate={localDay()}/></Field>
      <Field label="Expiry time (PKT, optional)"><input name="expiresTime" className={inputStyle} type="time" defaultValue={batch?.expires_time?.slice(0,5)}/></Field>
      <Field label="Lot selling price (leave blank for catalog price)"><input name="sellingPrice" className={inputStyle} defaultValue={batch?.selling_price ?? ""} type="number" min={0} step="0.0001"/></Field>
      <Field label="Lot warranty price"><input name="warrantyPrice" className={inputStyle} defaultValue={batch?.warranty_price??""} type="number" min="0.0001" step="0.0001" placeholder="No warranty price"/></Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="held" defaultChecked={batch?.held}/> Hold or recall this lot across all warehouses</label>
      <Field label="Notes"><textarea name="notes" className="min-h-24 rounded-lg border border-border bg-background p-3" maxLength={1000} defaultValue={batch?.notes}/></Field>
    </> : <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name"><input name="name" className={inputStyle} required maxLength={120} defaultValue={warehouse?.name ?? template?.name}/></Field>
        {kind==="warehouse" && <>
          <Field label="Warehouse code"><input name="code" className={inputStyle} required maxLength={32} readOnly={!!warehouse} pattern="[A-Za-z0-9\-]+" defaultValue={warehouse?.code}/></Field>
          <Field label="Location"><input name="location" className={inputStyle} maxLength={240} defaultValue={warehouse?.location}/></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={warehouse?.active ?? true}/> Active warehouse</label>
        </>}
      </div>
      {kind==="template" && <RowsEditor medicines={medicines} initial={template?.items} receipt={false}/>}
    </>}
    {errorBox(error)}<Button type="submit">{pending ? "Saving…" : "Save changes"}</Button>
  </fieldset></form>;
}
