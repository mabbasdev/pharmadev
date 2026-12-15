"use client";
import { PricingBadge } from "@/components/ui/pricing-badge";
import { customerPricingTier } from "@/lib/inventory/pricing-tier";
import { useRef,useState,useTransition,type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Archive,Ellipsis,ExternalLink,Eye,Pencil,Plus,Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { SearchInput } from "@/components/ui/search-input";
import { Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription } from "@/components/ui/dialog";
import { DropdownMenu,DropdownMenuContent,DropdownMenuItem,DropdownMenuLabel,DropdownMenuSeparator,DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { CatalogSelect,popupItem,popupSurface } from "../../inventory/medicines/catalog-fields";
import { mapsDirections } from "@/lib/inventory/delivery";
import { CustomerQuickView } from "./customer-quick-view";
import Link from "@/components/ui/feature-link";
import { Header,Field,inputStyle,LedgerTable,ActionLink,tableTheme } from "../../inventory/_ledger/ui";
import { savePOSGroup } from "../../inventory/_ledger/shop-actions";
import type { POSCustomer,CustomerGroup } from "@/lib/inventory/shop-types";

export function CustomerDirectory({customers,restricted=false}:{customers:POSCustomer[];restricted?:boolean}){
  const menuButton=useRef<HTMLButtonElement|null>(null);
  const [quickView,setQuickView]=useState<POSCustomer|null>(null);
  const [showArchived,setShowArchived]=useState(false);
  const [filter,setFilter]=useState("all");
  const [search,setSearch]=useState("");
  const [page,setPage]=useState(0);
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
    <LedgerTable title="Customer directory" mobileCards columns={["Name","Customer ID","Type","License #","Phone","Group","Discount","Delivery","Actions"]}
      rows={rows.slice(page*25,(page+1)*25).map(c=>[<Link key="profile" className="inline-flex min-w-0 items-center gap-2 font-semibold text-primary underline-offset-4 hover:underline focus-visible:underline" href={`/customers/all/${c.id}`}>
        <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-xs">{c.name.slice(0,2).toUpperCase()}</span><span className="break-words">{c.name}</span></Link>,c.customer_code||"—",c.kind==="pharmacy"?"Pharmacy":"Individual",<div key="license" className="grid justify-items-start gap-1"><span>{c.license_number||"—"}</span><PricingBadge customer tier={customerPricingTier(c)}/></div>,c.phone||"—",c.group_name||"—",`${Number(c.discount)}%`,
        (c.delivery_address||c.delivery_lat)&&<a key="map" className="text-primary underline-offset-4 hover:underline" href={mapsDirections({address:c.delivery_address??"",lat:c.delivery_lat??null,lng:c.delivery_lng??null})} target="_blank" rel="noreferrer">Open in Maps</a>,
        <DropdownMenu key={c.id} modal={false}>
          <DropdownMenuTrigger asChild>
            <Button size="icon" variant="ghost" id={`customer-actions-${c.id}`} className={tableTheme.trigger} aria-label={`Actions for ${c.name}`}><Ellipsis/></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" sideOffset={7} collisionPadding={12} className={`${popupSurface} z-[60] w-52`}>
            <DropdownMenuLabel className="truncate text-xs font-medium text-muted-foreground">{c.name}</DropdownMenuLabel>
            <DropdownMenuSeparator/>
            <DropdownMenuItem asChild className={`${popupItem} gap-2.5`}><Link href={`/customers/all/${c.id}`}><ExternalLink/>Open profile</Link></DropdownMenuItem>
            <DropdownMenuItem className={`${popupItem} gap-2.5`} onSelect={()=>{menuButton.current=document.getElementById(`customer-actions-${c.id}`) as HTMLButtonElement|null;setQuickView(c);}}><Eye/>Quick view</DropdownMenuItem>
            {!restricted&&!c.archived_at&&<DropdownMenuItem asChild className={`${popupItem} gap-2.5`}><Link href={`/customers/all/${c.id}/edit`}><Pencil/>Edit customer</Link></DropdownMenuItem>}
          </DropdownMenuContent>
        </DropdownMenu>])}/>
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
