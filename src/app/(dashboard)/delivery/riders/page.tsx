import { requireWorkspace } from "@/lib/auth/access";
import { notFound } from "next/navigation";
import { deliveryAccess,readDeliveryRoster,readRiders } from "@/lib/inventory/delivery-directory";
import { ActionLink,Header,LedgerTable } from "../../inventory/_ledger/ui";

export default async function Page(){
  if(!await deliveryAccess("/delivery/riders"))notFound();
  const {seller}=await requireWorkspace();
  if(seller){
    const roster=await readDeliveryRoster();
    return <main className="space-y-5"><Header title="Delivery personnel" description="Active riders in your workspace."/>
      <LedgerTable title="Delivery personnel" columns={["Rider","Verification"]} rows={roster.map(r=>[r.name,r.verified?"Verified":"Unverified"])}/>
    </main>;
  }
  const riders=await readRiders();
  return <main className="space-y-5">
    <Header title="Delivery Personnel" actions={<ActionLink primary href="/delivery/riders/new">Add rider</ActionLink>}/>
    <LedgerTable title="Delivery personnel" columns={["Rider","Phone","Vehicle","Verification","Availability","Delivered orders","Profile"]}
      rows={riders.map(r=>[r.name,r.phone,r.vehicle||"—",r.verified?"Verified":"Unverified",r.active?"Available":"Inactive",r.delivered,
        <ActionLink key={r.id} href={`/delivery/riders/${r.id}`}>View profile</ActionLink>])}/>
  </main>;
}
