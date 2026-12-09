import Image from "next/image";
import { notFound } from "next/navigation";
import { z } from "zod";
import { deliveryAccess,readDeliveries,readRiders } from "@/lib/inventory/delivery-directory";
import { ActionLink,Header } from "../../../inventory/_ledger/ui";
import DeliveriesTable from "../../deliveries-table";
import { RiderForm,RiderShare } from "../rider-form";

export default async function Page({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{q?:string}>}){
  const {id}=await params;
  if(!z.uuid().safeParse(id).success||!await deliveryAccess("/delivery/riders"))notFound();
  const {q}=await searchParams;
  const query=typeof q==="string"?q.trim().slice(0,160):"";
  const [[rider],rows]=await Promise.all([readRiders(id),readDeliveries({riderId:id,status:"delivered",query})]);
  if(!rider)notFound();
  return <main className="space-y-6">
    <Header title={rider.name} description={`${rider.verified?"Verified":"Unverified"} · ${rider.delivered} delivered orders`}
      actions={<><ActionLink href="/delivery/riders">Back to delivery personnel</ActionLink>
      <a className="inline-flex items-center rounded-lg border px-3 py-2 text-sm hover:bg-muted" href={`/delivery/riders/${id}/pdf`}>Download profile PDF</a></>}/>
    {rider.images.includes("photo")&&<Image key={rider.version} src={`/delivery/riders/${id}/image/photo?v=${encodeURIComponent(rider.version)}`}
      alt="" width={80} height={80} unoptimized className="size-20 rounded-xl object-cover"/>}
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <RiderForm rider={rider}/>
      <RiderShare id={id} existing={!!rider.share_expires_at && new Date(rider.share_expires_at)>new Date()} active={rider.active}/>
    </div>
    <h2 className="text-lg font-semibold">Delivered orders</h2>
    <DeliveriesTable rows={rows} riderId={id} query={query} status="delivered"/>
  </main>;
}
