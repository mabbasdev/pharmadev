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

export function ReportStats({values}:{values:[string,number][]}) {
  return <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
    {values.map(([label,value])=><section key={label} className="rounded-xl border bg-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-2 text-xl font-semibold tabular-nums">{value.toLocaleString("en",{maximumFractionDigits:4})}</p>
    </section>)}
  </div>;
}
