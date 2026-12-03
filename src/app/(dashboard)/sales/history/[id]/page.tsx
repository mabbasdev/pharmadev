import { SaleDetail } from "../../sale-detail";
export default async function Page({params}:{params:Promise<{id:string}>}) {
  return <SaleDetail id={(await params).id} invoices={false} history/>;
}
