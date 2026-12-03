import { ThermalReceipt } from "../../../thermal-receipt";
export default async function Page({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{format?:string}>}) {
  const [{id},{format}]=await Promise.all([params,searchParams]);
  return <ThermalReceipt id={id} path="/sales/history" format={format}/>;
}
