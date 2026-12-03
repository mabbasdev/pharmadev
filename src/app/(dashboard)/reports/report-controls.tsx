import { Button } from "@/components/ui/button";
import { ActionLink } from "../inventory/_ledger/ui";

export type ReportSearch=Record<string,string|undefined>;
export function reportPageNumber(value:string|undefined) {
  const number=Number(value);
  return Number.isSafeInteger(number)&&number>0?Math.min(number,10000):1;
}
export function ExportButtons({path,query}:{path:string;query:string}) {
  return <div className="flex flex-wrap gap-2">
    <Button variant="outline" asChild><a href={`${path}?${query}&format=pdf`} download>Download PDF</a></Button>
    <Button variant="outline" asChild><a href={`${path}?${query}&format=xlsx`} download>Download Excel</a></Button>
  </div>;
}
export function ReportPagination({path,query,page,more}:{path:string;query:string;page:number;more:boolean}) {
  if(page===1&&!more)return null;
  return <nav aria-label="Report pages" className="flex gap-2">
    {page>1&&<ActionLink href={`${path}?${query}&page=${page-1}`}>Previous</ActionLink>}
    {more&&<ActionLink href={`${path}?${query}&page=${page+1}`}>Next</ActionLink>}
  </nav>;
}
