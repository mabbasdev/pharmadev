"use client";
import { PricingBadge } from "@/components/ui/pricing-badge";
import { customerPricingTier } from "@/lib/inventory/pricing-tier";
import { useRef,useState,useSyncExternalStore,useTransition,type FormEvent,type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Archive,Columns3,Ellipsis,ExternalLink,Eye,MapPin,Pencil,Plus,Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { SearchInput } from "@/components/ui/search-input";
import { Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription } from "@/components/ui/dialog";
import { DropdownMenu,DropdownMenuCheckboxItem,DropdownMenuContent,DropdownMenuItem,DropdownMenuLabel,DropdownMenuSeparator,DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { CatalogSelect,popupItem,popupSurface } from "../../inventory/medicines/catalog-fields";
import { mapsDirections } from "@/lib/inventory/delivery";
import { CustomerQuickView } from "./customer-quick-view";
import Link from "@/components/ui/feature-link";
import { Header,Field,inputStyle,LedgerTable,ActionLink,tableTheme } from "../../inventory/_ledger/ui";
import { savePOSGroup } from "../../inventory/_ledger/shop-actions";
import type { POSCustomer,CustomerGroup } from "@/lib/inventory/shop-types";

const customerColumns = {
  id: "Customer ID",
  type: "Type",
  license: "License #",
  pricing: "Pricing tier",
  phone: "Phone",
  group: "Group",
  discount: "Discount",
  delivery: "Delivery",
} as const;
type CustomerColumn = keyof typeof customerColumns;
const customerColumnKeys = Object.keys(customerColumns) as CustomerColumn[];
const preferenceKey = "pharmadev-customer-directory-columns";
const readColumns = () => localStorage.getItem(preferenceKey);
const defaultColumns = () => null;
function subscribeToColumns(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(preferenceKey, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(preferenceKey, listener);
  };
}

function customerCells(customer: POSCustomer): Record<CustomerColumn, ReactNode> {
  return {
    id: <span className="whitespace-nowrap font-mono text-xs text-muted-foreground">{customer.customer_code || "—"}</span>,
    type: customer.kind === "pharmacy" ? "Pharmacy" : "Individual",
    license: customer.license_number?.trim() || <span className="text-xs font-medium text-muted-foreground">NILL</span>,
    pricing: <span className="whitespace-nowrap"><PricingBadge tier={customerPricingTier(customer)}/></span>,
    phone: <span className="whitespace-nowrap tabular-nums">{customer.phone || "—"}</span>,
    group: customer.group_name
      ? <span className="inline-flex rounded-md border bg-background/60 px-2 py-1 text-xs font-medium">{customer.group_name}</span>
      : "—",
    discount: <span className="tabular-nums">{Number(customer.discount)}%</span>,
    delivery: (customer.delivery_address || customer.delivery_lat != null) && <a
      className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-primary underline-offset-4 hover:underline"
      href={mapsDirections({address:customer.delivery_address ?? "",lat:customer.delivery_lat ?? null,lng:customer.delivery_lng ?? null})}
      target="_blank" rel="noreferrer"><MapPin className="size-3.5"/>Open in Maps</a>,
  };
}

const actionItem = `${popupItem} min-h-10 cursor-pointer gap-3 px-2.5 font-medium [&_svg]:text-muted-foreground data-[highlighted]:[&_svg]:text-primary`;

export function CustomerDirectory({customers,restricted=false}:{customers:POSCustomer[];restricted?:boolean}){
  const menuButton=useRef<HTMLButtonElement|null>(null);
  const [quickView,setQuickView]=useState<POSCustomer|null>(null);
  const [showArchived,setShowArchived]=useState(false);
  const [filter,setFilter]=useState("all");
  const [search,setSearch]=useState("");
  const [page,setPage]=useState(0);
  const savedColumns=useSyncExternalStore(subscribeToColumns,readColumns,defaultColumns);
  const visibleColumns=savedColumns===null ? customerColumnKeys : customerColumnKeys.filter(key=>savedColumns.split(",").includes(key));
  const query=search.trim().toLowerCase();
  const rows=customers.filter(c=>Boolean(c.archived_at)===showArchived&&(filter==="all"||c.kind===filter)&&[c.name,c.customer_code??"",c.phone,c.license_number??"",c.group_name??""].some(v=>v.toLowerCase().includes(query)));
  return <main className="space-y-5">
    <Header title="Customers" description="Manage individual and pharmacy accounts used at Point of Sale."
      actions={<>{!restricted&&<><ActionLink href="/customers/all/history">Customer History</ActionLink><ActionLink href="/customers/groups"><Users/> Customer groups</ActionLink></>}<Button asChild><Link href="/customers/all/new"><Plus/> Add customer</Link></Button></>}/>
    <section aria-label="Customer filters" className="grid gap-3 rounded-xl border border-border bg-card p-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center">
      <SearchInput aria-label="Search customers" placeholder="Search name, ID, phone, license or group" className="min-w-0" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}}/>
      <div className="sm:w-48"><CatalogSelect label="Filter customer type" value={filter} onChange={value=>{setFilter(value);setPage(0);}}
        items={[{value:"all",label:"All customers"},{value:"individual",label:"Individuals"},{value:"pharmacy",label:"Pharmacies"}]}/></div>
      {!restricted&&<label className="flex min-h-10 items-center gap-2 rounded-lg border bg-background px-3 text-sm">
        <Checkbox checked={showArchived} onCheckedChange={checked=>{setShowArchived(checked===true);setPage(0);}}/><Archive className="size-4 text-muted-foreground"/>Show archived</label>}
    </section>
    <div className="flex justify-end">
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="outline" aria-label="Customer columns"><Columns3/>Columns</Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className={`${popupSurface} w-52`}>
          <DropdownMenuLabel>Visible columns</DropdownMenuLabel>
          <DropdownMenuSeparator/>
          {customerColumnKeys.map(key=><DropdownMenuCheckboxItem key={key} checked={visibleColumns.includes(key)}
            className={popupItem} onSelect={event=>event.preventDefault()} onCheckedChange={checked=>{
              const next=checked ? [...visibleColumns,key] : visibleColumns.filter(column=>column!==key);
              localStorage.setItem(preferenceKey,next.join(","));
              window.dispatchEvent(new Event(preferenceKey));
            }}>{customerColumns[key]}</DropdownMenuCheckboxItem>)}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
    <LedgerTable title="Customer directory" mobileCards columns={["Name",...visibleColumns.map(key=>customerColumns[key]),"Actions"]}
      rows={rows.slice(page*25,(page+1)*25).map(customer=>{
        const cells=customerCells(customer);
        const profile=`/customers/all/${customer.id}`;
        const actionId=`customer-actions-${customer.id}`;
        return [
          <Link key="profile" className="inline-flex min-w-0 items-center gap-3 font-semibold text-primary underline-offset-4 hover:underline focus-visible:underline" href={profile}>
            <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-lg border border-primary/20 bg-primary/10 text-xs">{customer.name.slice(0,2).toUpperCase()}</span>
            <span className="break-words">{customer.name}</span>
          </Link>,
          ...visibleColumns.map(key=>cells[key]),
          <DropdownMenu key={customer.id} modal={false}>
            <DropdownMenuTrigger asChild>
              <Button size="icon" variant="ghost" id={actionId} className={tableTheme.trigger} aria-label={`Actions for ${customer.name}`}><Ellipsis/></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={8} collisionPadding={12}
              className={`${popupSurface} z-[60] w-56 max-w-[calc(100vw-1.5rem)] border-primary/15 shadow-2xl`}>
              <DropdownMenuLabel className="mb-1 rounded-lg bg-muted/55 px-2.5 py-2.5">
                <span className="block truncate">{customer.name}</span>
                {customer.customer_code&&<span className="mt-0.5 block truncate font-mono text-xs font-normal text-muted-foreground">{customer.customer_code}</span>}
              </DropdownMenuLabel>
              <DropdownMenuItem asChild className={actionItem}><Link href={profile}><ExternalLink/>Open profile</Link></DropdownMenuItem>
              <DropdownMenuItem className={actionItem} onSelect={()=>{
                menuButton.current=document.getElementById(actionId) as HTMLButtonElement|null;
                setQuickView(customer);
              }}><Eye/>Quick view</DropdownMenuItem>
              {!restricted&&!customer.archived_at&&<>
                <DropdownMenuSeparator/>
                <DropdownMenuItem asChild className={actionItem}><Link href={`${profile}/edit`}><Pencil/>Edit customer</Link></DropdownMenuItem>
              </>}
            </DropdownMenuContent>
          </DropdownMenu>,
        ];
      })}/>
    <nav aria-label="Customer directory pages" className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground" aria-live="polite">{rows.length? `${page*25+1}–${Math.min(rows.length,(page+1)*25)} of ${rows.length} customers` : "No matching customers"}</p>
      {rows.length>25&&<div className="flex gap-2"><Button type="button" variant="outline" disabled={page===0} onClick={()=>setPage(page-1)}>Previous</Button>
        <Button type="button" variant="outline" disabled={(page+1)*25>=rows.length} onClick={()=>setPage(page+1)}>Next</Button></div>}
    </nav>
    <CustomerQuickView restricted={restricted} customer={quickView} onClose={()=>{setQuickView(null);requestAnimationFrame(()=>menuButton.current?.focus());}}/>
  </main>;
}

function GroupForm({group,done}:{group?:CustomerGroup;done:()=>void}){
  const [pending,start]=useTransition();const [error,setError]=useState("");
  const key=useRef(group?.id??null);
  function save(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setError("");const form=new FormData(e.currentTarget);key.current??=crypto.randomUUID();
    start(async()=>{try{const result=await savePOSGroup({id:key.current,label:String(form.get("name")),discount:String(form.get("discount")),create:!group});
      if(result.error)setError(result.error);else done();}catch{setError("Could not confirm the group save.");}});
  }
  return <form onSubmit={save}><fieldset disabled={pending} className="space-y-4">
    <Field label="Group name"><input name="name" required className={inputStyle} maxLength={160} defaultValue={group?.name}/></Field>
    <Field label="Discount (%)"><input name="discount" type="number" required min={0} max={100} step="0.001" defaultValue={group?.discount??"0"} className={inputStyle}/></Field>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    <Button type="submit">{pending?"Saving…":"Save group"}</Button>
  </fieldset></form>;
}

export function GroupDirectory({groups}:{groups:CustomerGroup[]}){
  const [draft,setDraft]=useState<CustomerGroup|"new"|null>(null);const router=useRouter();
  return <main className="space-y-5"><Header title="Customer Groups" description="Set the discount applied automatically at checkout for each customer group."
    actions={<><ActionLink href="/customers/all">Back to customers</ActionLink><Button onClick={()=>setDraft("new")}><Plus/> Add group</Button></>}/>
    <LedgerTable title="Customer discount groups" columns={["Group","Automatic discount","Actions"]} rows={groups.map(g=>[g.name,`${Number(g.discount)}%`,<Button key={g.id} size="sm" variant="outline" onClick={()=>setDraft(g)}>Edit</Button>])}/>
    <Dialog open={!!draft} onOpenChange={v=>{if(!v)setDraft(null);}}><DialogContent>
      <DialogHeader><DialogTitle>{draft==="new"?"Add group":"Edit group"}</DialogTitle><DialogDescription>Changes apply to future checkout quotes.</DialogDescription></DialogHeader>
      {draft&&<GroupForm key={draft==="new"?"new":draft.id} group={draft==="new"?undefined:draft} done={()=>{setDraft(null);router.refresh();}}/>}
    </DialogContent></Dialog>
  </main>;
}
