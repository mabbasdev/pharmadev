import { Documents } from "@/app/(dashboard)/inventory/_ledger/documents";
export const dynamic = "force-dynamic";
export default async function Page({searchParams}:{searchParams:Promise<{page?:string}>}) {
  return <Documents kind="sale" path="/sales/invoices" title="Sales Invoices" description="Review posted sales and their batch allocations." page={(await searchParams).page}/>;
}
