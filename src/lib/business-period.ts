export const businessZone="Asia/Karachi";
export const periods={today:"Today",yesterday:"Last day",week:"This week",lastWeek:"Last week",month:"This month",lastMonth:"Last month",year:"This year",lastYear:"Last year",all:"All dates",custom:"Custom dates"} as const;
export type Period=keyof typeof periods;
export type TimeRange={key:Period;from:string;to:string;label:string};

export function localDay(now=new Date()) {
  const parts=new Intl.DateTimeFormat("en-GB",{timeZone:businessZone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
  const get=(type:string)=>parts.find(part=>part.type===type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}
const day=(date:Date)=>date.toISOString().slice(0,10);
export const shiftDay=(value:string,offset:number)=>day(new Date(Date.parse(value+"T00:00:00Z")+offset*86400000));
function validDate(value:unknown):value is string {
  if(typeof value!=="string"||!/^20\d{2}-\d{2}-\d{2}$/.test(value))return false;
  const date=new Date(value+"T00:00:00Z");
  return Number.isFinite(date.getTime())&&day(date)===value;
}
export function readRange(search:{period?:unknown;from?:unknown;to?:unknown},fallback:Period="month",today=localDay()):TimeRange {
  const chosen=typeof search.period==="string"&&Object.hasOwn(periods,search.period)?search.period as Period:fallback;
  const [year,month]=today.split("-").map(Number);
  const monthStart=(offset=0)=>day(new Date(Date.UTC(year,month-1+offset,1)));
  const monday=shiftDay(today,-(new Date(today+"T00:00:00Z").getUTCDay()+6)%7);
  const yearStart=(offset=0)=>`${year+offset}-01-01`;
  let [from,to]=({
    today:[today,today],yesterday:[shiftDay(today,-1),shiftDay(today,-1)],week:[monday,today],
    lastWeek:[shiftDay(monday,-7),shiftDay(monday,-1)],month:[monthStart(),today],
    lastMonth:[monthStart(-1),shiftDay(monthStart(),-1)],year:[yearStart(),today],
    lastYear:[yearStart(-1),shiftDay(yearStart(),-1)],all:["2000-01-01",today],custom:[monthStart(),today],
  } satisfies Record<Period,string[]>)[chosen];
  if(chosen==="custom"&&validDate(search.from)&&validDate(search.to)&&search.from<=search.to){
    from=search.from;to=search.to;
  }
  return {key:chosen,from,to,label:periods[chosen]};
}
export function rangeQuery(range:TimeRange) {
  return new URLSearchParams({period:range.key,from:range.from,to:range.to});
}
export function dateBucket(range:TimeRange) {
  const days=(Date.parse(range.to)-Date.parse(range.from))/86400000;
  if(days===0)return "hour";
  if(days<=42)return "day";
  if(days<=120)return "week";
  return days<=1096?"month":"year";
}
