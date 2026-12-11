import "server-only";
import { personProfilePdf,profilePhotoForPdf } from "./person-pdf";
import type { Seller } from "./data";
import { formatDate } from "@/lib/utils";

export async function sellerProfilePdf(seller:Seller){
  return personProfilePdf({
    id:seller.id,type:"Seller",name:seller.name,status:seller.archived_at?"Archived":seller.revoked?"Inactive":"Active seller",
    photo:await profilePhotoForPdf(seller.avatar),
    detailGroups:[
      {title:"Contact",fields:[{label:"Email",value:seller.email},{label:"Phone",value:seller.phone}]},
      {title:"Workspace",fields:[{label:"Joined",value:formatDate(seller.joined_at)},{label:"Account ID",value:seller.id}]},
    ],
  });
}
