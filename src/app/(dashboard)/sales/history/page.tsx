import { SalesListPage,type SalesSearch } from "../sales-list-page";
export default function Page({searchParams}:{searchParams:SalesSearch}) {
  return <SalesListPage invoices={false} history searchParams={searchParams}/>;
}
