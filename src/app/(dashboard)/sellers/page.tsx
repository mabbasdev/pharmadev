import { requireStaff } from "@/lib/auth/access";
import { readSellers } from "@/lib/sellers/data";
import { formatDate } from "@/lib/utils";
import Link from "@/components/ui/feature-link";
import { Header,LedgerTable,panelStyle,ActionLink } from "../inventory/_ledger/ui";
import { SellerForm } from "./forms";

export default async function SellersPage(){
  await requireStaff();
  const sellers=await readSellers();
  const columns=["Seller","Email","Phone","Joined","Status","Actions"];
  const rows=(archived:boolean)=>sellers.filter(s=>!!s.archived_at===archived).map(s=>[
    <Link key={s.id} href={`/sellers/${s.id}`} className="font-semibold text-primary hover:underline">{s.name}</Link>,s.email,s.phone||"—",
    formatDate(s.joined_at),s.archived_at?"Archived":s.revoked?"Inactive":"Active",
    <ActionLink key="profile" href={`/sellers/${s.id}`}>View profile</ActionLink>,
  ]);
  return <main className="space-y-5">
    <Header title="Sellers" description="Manage seller accounts and review their sales and returns." actions={<ActionLink href="/settings/security">Password settings</ActionLink>}/>
    <section className={panelStyle}><h2 className="font-semibold">Seller accounts</h2><LedgerTable title="Seller accounts" columns={columns} rows={rows(false)}/></section>
    <section className={panelStyle}><h2 className="font-semibold">Add seller</h2><SellerForm/></section>
    <section className={panelStyle}><h2 className="font-semibold">Seller history</h2><LedgerTable title="Seller history" columns={columns} rows={rows(true)}/></section>
  </main>;
}
