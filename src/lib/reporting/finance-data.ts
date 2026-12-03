import "server-only";
import { developmentConnection } from "@/lib/db/development";
import { businessZone,type TimeRange } from "@/lib/business-period";
import { formatCurrency } from "@/lib/utils";

export async function readFinanceReport(kind:"tax"|"profit-loss",range:TimeRange,formatted:boolean){
  const {sql,distributor}=developmentConnection();
  const data=await sql`SELECT to_char(e.posted_at AT TIME ZONE ${businessZone},'YYYY-MM') AS month,e.currency,
    sum(e.net)::text AS net,sum(e.tax)::text AS tax,sum(e.cost)::text AS cost,
    count(*) FILTER(WHERE e.cost IS NULL)::int AS unknown
    FROM detailed_sales_report e JOIN distributors d ON d.id=e.distributor_id
    WHERE d.code=${distributor} AND e.posted_at>=${range.from}::date::timestamp AT TIME ZONE ${businessZone}
      AND e.posted_at<(${range.to}::date+1)::timestamp AT TIME ZONE ${businessZone}
    GROUP BY 1,2 ORDER BY 1 DESC,2`;
  const summary:[string,number][]=[];
  for(const currency of new Set(data.map(row=>String(row.currency)))){
    const rows=data.filter(row=>row.currency===currency);
    if(kind==="tax")summary.push([`Net sales tax (${currency})`,rows.reduce((total,row)=>total+Number(row.tax),0)]);
    else{
      const net=rows.reduce((total,row)=>total+Number(row.net),0),unknown=rows.reduce((total,row)=>total+row.unknown,0);
      summary.push([`Net revenue (${currency})`,net],[`Entries missing cost (${currency})`,unknown]);
      if(!unknown)summary.push([`Gross profit (${currency})`,net-rows.reduce((total,row)=>total+Number(row.cost),0)]);
    }
  }
  if(!summary.length)summary.push(["Entries",0]);
  const money=(amount:number,currency:string)=>formatted?formatCurrency(amount,currency):amount;
  return {summary,table:{columns:kind==="tax"?["Month","Currency","Net sales tax"]:["Month","Currency","Net revenue","Cost of goods","Gross profit","Entries missing cost"],
    rows:data.map(row=>kind==="tax"?[row.month,row.currency,money(Number(row.tax),row.currency)]:
      [row.month,row.currency,money(Number(row.net),row.currency),row.unknown?null:money(Number(row.cost),row.currency),
        row.unknown?null:money(Number(row.net)-Number(row.cost),row.currency),row.unknown])}};
}
