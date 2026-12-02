import { ThermalReceipt } from "@/app/(dashboard)/sales/thermal-receipt";

export const dynamic = "force-dynamic";

export default async function Page({params,searchParams}: {params:Promise<{id:string}>;searchParams:Promise<{format?:string}>}) {
  const [{id},{format}]=await Promise.all([params,searchParams]);
  return <ThermalReceipt id={id} path="/sales/invoices" format={format}/>;
}
