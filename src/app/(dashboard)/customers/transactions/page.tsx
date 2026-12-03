import { AccountActivity } from "./account-activity";
import type { ReportSearch } from "../../reports/report-controls";

export default async function Page({searchParams}:{searchParams:Promise<ReportSearch>}) {
  return <main><AccountActivity path="/customers/transactions" search={await searchParams}/></main>;
}
