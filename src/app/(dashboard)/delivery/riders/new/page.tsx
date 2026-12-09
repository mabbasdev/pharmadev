import { notFound } from "next/navigation";
import { deliveryAccess } from "@/lib/inventory/delivery-directory";
import { ActionLink,Header } from "../../../inventory/_ledger/ui";
import { RiderForm } from "../rider-form";

export default async function Page(){
  if(!await deliveryAccess("/delivery/riders"))notFound();
  return <main className="max-w-6xl space-y-5">
    <Header title="Add delivery rider" actions={<ActionLink href="/delivery/riders">Back to delivery personnel</ActionLink>}/>
    <RiderForm/>
  </main>;
}
