export const salesColumns=["Date (PKT)","Reference","Type","Warehouse","Customer","Seller","Supplier","Shipment","Reason","Currency","Net revenue"] as const;
export type SalesColumn=typeof salesColumns[number];
export function readColumnSelection(value:unknown):SalesColumn[] {
  if(typeof value!=="string")return [...salesColumns];
  const chosen=value.split(",");
  return salesColumns.filter(column=>column==="Reference"||column==="Seller"||column==="Supplier"||chosen.includes(column));
}
export function exportColumnSelection(columns:SalesColumn[]) {
  return salesColumns.filter(column=>["Date (PKT)","Reference","Type","Currency","Net revenue"].includes(column)||columns.includes(column));
}

export const shipmentLabels={walk_in:"Walk-in",collection:"Customer collection",pending:"Pending shipment",dispatched:"Dispatched to rider",picked_up:"Picked up",delivered:"Delivered"} as const;
export const salesEvents=["Sale","Refund","Reversal","Invoice revision"] as const;
