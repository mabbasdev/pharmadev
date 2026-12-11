import type { DeliveryRow } from "./delivery-directory";
import { formatCurrency,formatDate } from "@/lib/utils";
import { shipmentLabel } from "./sales-invoice-display";

export const deliveryColumns={seller_name:"Seller",
  posted_at:"Invoice date",customer:"Customer",customer_code:"Customer ID",phone:"Customer phone",address:"Delivery address",
  status:"Delivery status",rider:"Delivery man",rider_phone:"Delivery man phone",total:"Current total",balance:"Amount due",
} as const;
export type DeliveryColumn=keyof typeof deliveryColumns;
export const deliveryStatuses=["pending","dispatched","picked_up","delivered"] as const;
export const defaultDeliveryColumns:DeliveryColumn[]=["posted_at","customer","seller_name","address","status","rider","balance"];

export function selectedDeliveryColumns(raw:string|null|undefined){
  if(raw==null)return defaultDeliveryColumns;
  return [...new Set(raw.split(",").filter((value):value is DeliveryColumn=>Object.hasOwn(deliveryColumns,value)))];
}
export function deliveryCell(row:DeliveryRow,key:DeliveryColumn){
  if(key==="posted_at")return formatDate(row.posted_at);
  if(key==="status")return shipmentLabel(row.status);
  if(key==="total"||key==="balance")return formatCurrency(row[key],row.currency);
  return row[key]||"—";
}
