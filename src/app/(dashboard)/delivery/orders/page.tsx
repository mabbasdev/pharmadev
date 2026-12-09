import { notFound } from "next/navigation";
import { deliveryAccess,readDeliveries,readDeliveryRoster } from "@/lib/inventory/delivery-directory";
import { deliveryStatuses } from "@/lib/inventory/delivery-table";
import { ActionLink, Header } from "../../inventory/_ledger/ui";
import DeliveriesTable from "../deliveries-table";

export default async function Page({searchParams}:{searchParams:Promise<{q?:string;status?:string}>}){
  if(!await deliveryAccess("/delivery/orders"))notFound();
  const params=await searchParams;
  const query=typeof params.q==="string"?params.q.slice(0,160).trim():"";
  const status=deliveryStatuses.find(value=>value===params.status)??"";
  const [rows,riders]=await Promise.all([readDeliveries({query,status}),deliveryAccess("/delivery/riders").then(allowed=>allowed?readDeliveryRoster():[])]);
  return <main className="space-y-5">
    <Header title="Deliveries" description="Assign riders and track customer shipments." actions={<ActionLink href="/delivery/riders">Delivery personnel</ActionLink>}/>
    <DeliveriesTable rows={rows} riders={riders} query={query} status={status}/>
  </main>;
}
