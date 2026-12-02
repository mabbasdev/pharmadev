import { Documents } from "@/app/(dashboard)/inventory/_ledger/documents";
export const dynamic = "force-dynamic";
export default async function Page({searchParams}:{searchParams:Promise<{page?:string}>}) {
  return <Documents kind="receipt" path="/purchases/goods-received" title="Goods Received" description="Post supplier deliveries and verified opening lots." action="New receipt" page={(await searchParams).page}/>;
}
