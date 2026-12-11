import { notFound } from "next/navigation";
import { requireWorkspace } from "@/lib/auth/access";
import { readSellers } from "@/lib/sellers/data";
import { imageKitConfigured } from "@/lib/media/imagekit";
import { routeFeatureState } from "@/lib/features/definitions";
import { requireInventoryProject } from "../inventory/_ledger/page-data";
import { ActionLink } from "../inventory/_ledger/ui";
import { SellerIdentity } from "../sellers/identity";
import ProfileClient from "../profile/profile-client";

export default async function SellerProfile(){
  const {user,seller}=await requireWorkspace();
  const {policies}=await requireInventoryProject();
  if(!seller||routeFeatureState("/settings/profile",policies)!=="available")notFound();
  const [[profile],uploadsEnabled]=await Promise.all([readSellers(user.id),imageKitConfigured()]);
  if(!profile)notFound();
  return <main className="max-w-6xl space-y-5">
    <SellerIdentity seller={profile} own>
      <ActionLink href="/dashboard">My dashboard</ActionLink>
      <ActionLink href="/seller-profile/pdf">Download profile PDF</ActionLink>
    </SellerIdentity>
    <ProfileClient seller profile={{...profile,title:"Seller"}} photo={profile.avatar} uploadsEnabled={uploadsEnabled}/>
  </main>;
}
