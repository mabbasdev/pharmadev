import { ReturnReview,type ReturnSearch } from "../../reports/return-review";

export default function Page({searchParams}:{searchParams:ReturnSearch}){
  return <ReturnReview purchase={false} searchParams={searchParams}/>;
}
