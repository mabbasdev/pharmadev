import { requireWorkspace } from "@/lib/auth/access";
import { notFound } from "next/navigation";
import { deliveryAccess,readDeliveries,readDeliveryRoster } from "@/lib/inventory/delivery-directory";
import { deliveryStatuses } from "@/lib/inventory/delivery-table";
import DeliveriesTable from "../deliveries-table";

export default async function Page({searchParams}:{searchParams:Promise<{q?:string;status?:string}>}){
  if(!await deliveryAccess("/delivery/orders"))notFound();
  const {seller}=await requireWorkspace();
  const params=await searchParams;
  const query=typeof params.q==="string"?params.q.slice(0,160).trim():"";
  const status=deliveryStatuses.find(value=>value===params.status)??"";
  const canAssign=await deliveryAccess("/delivery/riders");
  const [rows,riders]=await Promise.all([readDeliveries({query,status}),canAssign?readDeliveryRoster():[]]);
  return <main className="space-y-5">
    <DeliveriesTable canAssign={canAssign} restricted={seller} rows={rows} riders={riders} query={query} status={status}/>
  </main>;
}
