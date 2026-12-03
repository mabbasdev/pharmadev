import { FinanceReport } from "../finance-report";
import type { ReportSearch } from "../report-controls";

export default async function Page({searchParams}:{searchParams:Promise<ReportSearch>}){
  return <FinanceReport kind="profit-loss" search={await searchParams}/>;
}
