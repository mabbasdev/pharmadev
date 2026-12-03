import { ReportView,type ReportSearch } from "../report-view";
export default async function Page({searchParams}:{searchParams:Promise<ReportSearch>}) {
  return <ReportView kind="customers" search={await searchParams}/>;
}
