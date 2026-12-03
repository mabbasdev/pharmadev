import { FinanceReport } from "../finance-report";
import type { ReportSearch } from "../report-controls";

export default async function Page({searchParams}:{searchParams:Promise<ReportSearch>}){
  return <FinanceReport kind="tax" search={await searchParams}/>;
}
