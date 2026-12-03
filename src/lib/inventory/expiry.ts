import { localDay } from "@/lib/business-period";

export const expiryLevels={
  expired:{label:"Expired",tone:"bg-destructive/10 text-destructive"},
  critical:{label:"Due within 7 days",tone:"bg-destructive/10 text-destructive"},
  soon:{label:"Expiring soon",tone:"bg-warning/10 text-warning"},
  later:{label:"More time remaining",tone:"bg-success/10 text-success"},
} as const;

export function expiryStatus(date:string,leadDays=30,today=localDay()) {
  const days=Math.round((Date.parse(date+"T00:00:00Z")-Date.parse(today+"T00:00:00Z"))/86400000);
  const level=days<0?"expired":days<=7?"critical":days<=Math.max(7,leadDays)?"soon":"later";
  return {days,level,...expiryLevels[level]} as const;
}

export function expiryMessage(days:number) {
  if(days===0)return "Expires today";
  if(days<0)return `Expired ${-days} day${days===-1?"":"s"} ago`;
  return `Expires in ${days} day${days===1?"":"s"}`;
}
