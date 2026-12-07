import { reviewDownload } from "../../../reports/review-download";

export async function GET(request:Request){
  return reviewDownload(request,"purchase-returns");
}
