import { DocumentDetail } from "@/app/(dashboard)/inventory/_ledger/documents";
export const dynamic = "force-dynamic";
export default async function Page({params}:{params:Promise<{id:string}>}) {
  return <DocumentDetail id={(await params).id} path="/inventory/adjustments" kinds={["adjustment"]}/>;
}
