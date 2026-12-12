import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth/access";
import { readSellers,sellerIdPattern } from "@/lib/sellers/data";
import { readFeatureSettings } from "@/lib/features/settings";
import { ActionLink } from "../../../inventory/_ledger/ui";
import { SellerIdentity } from "../../identity";
import { SellerDashboard } from "../../dashboard";

export default async function ReadOnlySellerDashboard({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<Record<string,string|undefined>>}){
  await requireStaff();
  const {id}=await params;
  if(!sellerIdPattern.test(id))notFound();
  const [[seller],{policies},search]=await Promise.all([readSellers(id),readFeatureSettings(),searchParams]);
  if(!seller)notFound();
  return <div className="min-w-0 space-y-5">
    <SellerIdentity seller={seller}>
      <ActionLink href="/dashboard">Distributor dashboard</ActionLink>
      <ActionLink href={`/sellers/${id}`}>Seller profile</ActionLink>
    </SellerIdentity>
    <SellerDashboard seller={seller} search={search} policies={policies}/>
  </div>;
}
