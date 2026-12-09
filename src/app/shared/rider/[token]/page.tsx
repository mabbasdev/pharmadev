import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { readSharedRider } from "@/lib/inventory/delivery-directory";

export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Delivery rider · PharmaDev",robots:{index:false,follow:false},referrer:"no-referrer"};

export default async function Page({params}:{params:Promise<{token:string}>}){
  const rider=await readSharedRider((await params).token);
  if(!rider)notFound();
  return <main className="mx-auto max-w-xl px-4 py-10">
    <section className="space-y-5 rounded-2xl border bg-card p-6">
      <p className="text-sm text-muted-foreground">PharmaDev delivery personnel</p>
      <h1 className="text-2xl font-bold">{rider.name}</h1>
      <dl className="space-y-3 text-sm">
        <div><dt className="font-medium">Verification</dt><dd>{rider.verified?"Verified by the workspace":"Unverified"}</dd></div>
        <div><dt className="font-medium">Vehicle</dt><dd>{rider.vehicle||"—"}</dd></div>
      </dl>
    </section>
  </main>;
}
