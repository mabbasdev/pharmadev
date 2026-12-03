import "server-only";
import { readBatches } from "@/lib/inventory/ledger";
import { readExpirySettings } from "@/lib/inventory/notifications";
import { formatExpiryCutoff,lotExpiryStatus } from "@/lib/inventory/expiry";
import type { TimeRange } from "@/lib/business-period";

export async function readExpiryReport(range:TimeRange,status:string) {
  const [lots,settings]=await Promise.all([readBatches(),readExpirySettings()]);
  const visible=lots.filter(lot=>(Number(lot.physical)>0||Number(lot.in_transit)>0)&&lot.expires_on>=range.from&&lot.expires_on<=range.to)
    .map(lot=>({...lot,expiry:lotExpiryStatus(lot.expiry_cutoff,settings.lead_minutes)}))
    .filter(lot=>status==="all"||lot.expiry.level===status);
  const summary:[string,number][]=[
    ["Dated lots",visible.length],["Units on hand",visible.reduce((total,lot)=>total+Number(lot.physical),0)],
    ["Expired units",visible.reduce((total,lot)=>total+(lot.expiry.level==="expired"?Number(lot.physical):0),0)],
    ["Saleable units",visible.reduce((total,lot)=>total+Number(lot.saleable),0)],
  ];
  const table={columns:["Medicine","SKU","Lot","Expiry (PKT)","Status","On hand","Saleable","In transit"],
    rows:visible.map(lot=>[lot.medicine,lot.sku,lot.lot_number,formatExpiryCutoff(lot.expiry_cutoff),lot.expiry.message,Number(lot.physical),Number(lot.saleable),Number(lot.in_transit)])};
  return {visible,summary,table};
}
