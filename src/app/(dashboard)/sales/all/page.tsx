import { SalesListPage, type SalesSearch } from "../sales-list-page";

export const dynamic = "force-dynamic";

export default function Page({searchParams}:{searchParams:SalesSearch}) {
  return <SalesListPage invoices={false} searchParams={searchParams}/>;
}
