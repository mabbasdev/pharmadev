import { requireWorkspace } from "@/lib/auth/access";
import { routeFeatureState } from "@/lib/features/definitions";
import { readFeatureSettings } from "@/lib/features/settings";
import { readSellers } from "@/lib/sellers/data";
import { sellerProfilePdf } from "@/lib/sellers/seller-profile-pdf";

export async function GET(){
  const {user,seller}=await requireWorkspace();
  if(!seller||routeFeatureState("/settings/profile",(await readFeatureSettings()).policies)!=="available")return new Response(null,{status:404});
  const [profile]=await readSellers(user.id);
  return profile?sellerProfilePdf(profile):new Response(null,{status:404});
}
