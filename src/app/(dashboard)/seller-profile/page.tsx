import { notFound } from "next/navigation";
import { requireWorkspace } from "@/lib/auth/access";
import { readSellers } from "@/lib/sellers/data";
import { formatDate } from "@/lib/utils";
import { Header,panelStyle } from "../inventory/_ledger/ui";

export default async function SellerProfile(){
  const {user,seller}=await requireWorkspace();
  if(!seller)notFound();
  const [profile]=await readSellers(user.id);
  if(!profile)notFound();
  return <main className="max-w-3xl space-y-5">
    <Header title="My profile" description="Contact your distributor to update your profile or reset your password."/>
    <dl className={panelStyle}>
      {[["Name",profile.name],["Email",profile.email],["Phone",profile.phone||"—"],["Joined",formatDate(profile.joined_at)]].map(([label,value])=>
        <div key={label} className="grid gap-1 sm:grid-cols-2"><dt className="text-muted-foreground">{label}</dt><dd>{value}</dd></div>)}
    </dl>
  </main>;
}
