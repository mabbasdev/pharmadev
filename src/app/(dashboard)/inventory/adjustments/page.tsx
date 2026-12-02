import { Documents } from "@/app/(dashboard)/inventory/_ledger/documents";
export const dynamic = "force-dynamic";
export default async function Page({searchParams}:{searchParams:Promise<{page?:string}>}) {
  return <Documents kind="adjustment" path="/inventory/adjustments" title="Stock Adjustments" description="Record counted differences against a specific lot and receipt layer." action="New adjustment" page={(await searchParams).page}/>;
}
