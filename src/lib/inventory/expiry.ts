export const expiryLevels={
  expired:{label:"Expired",tone:"bg-destructive/10 text-destructive"},
  critical:{label:"Due soon",tone:"bg-destructive/10 text-destructive"},
  soon:{label:"Expiring soon",tone:"bg-warning/10 text-warning"},
  later:{label:"More time remaining",tone:"bg-success/10 text-success"},
} as const;

const expiryFormatter=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Karachi",dateStyle:"medium",timeStyle:"short"});
export function formatExpiryCutoff(cutoff:string) {
  return expiryFormatter.format(new Date(cutoff));
}

export function lotExpiryStatus(cutoff:string,leadMinutes:number,now=Date.now()) {
  const minutes=(Date.parse(cutoff)-now)/60_000;
  const level=minutes<=0?"expired":minutes<=Math.min(1440,leadMinutes)?"critical":minutes<=leadMinutes?"soon":"later";
  const duration=Math.abs(minutes);
  const unit=duration>=1440?"day":duration>=60?"hour":"minute";
  const amount=Math.max(1,Math.ceil(duration/(unit==="day"?1440:unit==="hour"?60:1)));
  const remaining=`${amount} ${unit}${amount===1?"":"s"}`;
  return {minutes,level,...expiryLevels[level],message:minutes<=0?`Expired ${remaining} ago`:`Expires in ${remaining}`};
}
