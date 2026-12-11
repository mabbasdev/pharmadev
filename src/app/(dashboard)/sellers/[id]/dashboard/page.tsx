import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth/access";
import { readSellers,sellerIdPattern } from "@/lib/sellers/data";
import { readFeatureSettings } from "@/lib/features/settings";
import { ActionLink,Header } from "../../../inventory/_ledger/ui";
import { SellerDashboard } from "../../dashboard";

export default async function ReadOnlySellerDashboard({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<Record<string,string|undefined>>}){
  await requireStaff();
  const {id}=await params;
  if(!sellerIdPattern.test(id))notFound();
  const [[seller],{policies},search]=await Promise.all([readSellers(id),readFeatureSettings(),searchParams]);
  if(!seller)notFound();
  return <main className="space-y-5">
    <Header title={`${seller.name}’s dashboard`} description="Read-only view of sales, returns and tasks."
      actions={<><ActionLink href="/dashboard">Distributor dashboard</ActionLink><ActionLink href={`/sellers/${id}`}>Seller profile</ActionLink></>}/>
    <SellerDashboard seller={seller} search={search} policies={policies}/>
  </main>;
}
