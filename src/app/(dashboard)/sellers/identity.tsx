import Image from "next/image";
import { CalendarDays,Mail,Phone } from "lucide-react";
import { formatDate } from "@/lib/utils";
import type { Seller } from "@/lib/sellers/data";

export function SellerIdentity({seller,children,own=false}:{seller:Seller;children?:React.ReactNode;own?:boolean}){
  const fields=[{icon:Mail,label:"Email",value:seller.email},{icon:Phone,label:"Phone",value:seller.phone||"—"},
    {icon:CalendarDays,label:"Joined",value:formatDate(seller.joined_at)}];
  return <header className="rounded-2xl border bg-card">
    <div className="flex flex-col gap-4 rounded-t-2xl bg-gradient-to-br from-primary/15 via-primary/5 to-transparent p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
      <div className="flex min-w-0 items-center gap-4">
        {seller.avatar?<Image src={seller.avatar} alt="" width={72} height={72} unoptimized className="size-16 shrink-0 rounded-2xl border object-cover sm:size-[72px]"/>:
          <span className="grid size-16 shrink-0 place-items-center rounded-2xl border bg-primary/10 text-xl font-semibold text-primary sm:size-[72px]">{seller.name.trim().slice(0,2).toUpperCase()}</span>}
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-medium text-muted-foreground">{own?"My Profile":"Seller profile"}</p>
          <h1 className="break-words text-2xl font-bold">{seller.name}</h1>
          <p className="text-sm text-muted-foreground">{seller.archived_at?"Archived":seller.revoked?"Inactive":"Active seller"}</p>
        </div>
      </div>
      {children&&<div className="flex flex-wrap gap-2">{children}</div>}
    </div>
    <dl className="grid gap-3 border-t p-4 text-sm sm:grid-cols-3 sm:px-6">
      {fields.map(({icon:Icon,label,value})=><div key={label} className="min-w-0">
        <dt className="flex items-center gap-2 text-xs text-muted-foreground"><Icon className="size-4"/>{label}</dt>
        <dd className="mt-1 break-words font-medium">{value}</dd>
      </div>)}
    </dl>
  </header>;
}
