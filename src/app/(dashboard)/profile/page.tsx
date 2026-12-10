import { notFound } from "next/navigation";
import { routeFeatureState } from "@/lib/features/definitions";
import { workspaceConfigured } from "@/lib/db/development";
import { imageKitConfigured } from "@/lib/media/imagekit";
import { readOperator } from "@/lib/operator-profile";
import { readProfileImage } from "@/lib/media/profile-images";
import { requireInventoryProject } from "../inventory/_ledger/page-data";
import ProfileClient from "./profile-client";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const {policies}=await requireInventoryProject();
  if(routeFeatureState("/settings/profile",policies)!=="available")notFound();
  const [profile,photo]=await Promise.all([readOperator(),readProfileImage()]);
  return <ProfileClient profile={profile} photo={photo} uploadsEnabled={workspaceConfigured()&&await imageKitConfigured()}/>;
}
