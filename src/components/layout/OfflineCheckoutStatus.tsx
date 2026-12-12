import { NetworkStatus } from "./NetworkStatus";
import Link from "next/link";
import { developmentConnection } from "@/lib/db/development";

export async function OfflineCheckoutStatus({sellerId}:{sellerId:string|null}){
  const {sql,distributor}=developmentConnection();
  const [row]=await sql`SELECT count(*) FILTER(WHERE q.state='local')::int AS pending,count(*) FILTER(WHERE q.state='review')::int AS review
    FROM pharmadev_offline_checkout q JOIN distributors d ON d.id=q.distributor_id WHERE d.code=${distributor} AND (${sellerId}::text IS NULL OR q.actor_id=${sellerId})`;
  return <aside className="mb-4 flex flex-wrap justify-between gap-2 rounded-xl border bg-card px-4 py-2 text-sm">
    <span><NetworkStatus/> · {row?.pending??0} queued · {row?.review??0} need review</span>
    {!sellerId&&<Link href="/offline-sync" className="text-primary hover:underline">View sync queue</Link>}
  </aside>;
}
