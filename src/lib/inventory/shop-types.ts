export type CustomerGroup = {id:string; name:string; discount:string};
export type POSCustomer = {id:string; customer_code?:string; license_number?:string; license_expires_on?:string|null; contact_email?:string; contact_name?:string; name:string; phone:string; kind:"individual"|"pharmacy"; group_id:string|null; group_name:string|null; discount:string; archived_at?:string|null; delivery_address?:string; delivery_lat?:string|null; delivery_lng?:string|null};
export type ShipmentRequest = {
  id:string; source:string; destination:string; warehouse_id:string; destination_id:string; reference:string;
  state:"pending"|"approved"|"rejected"; status:"Pending approval"|"Rejected"|"In transit"|"Received"|"Returned";
  relocate:boolean; submitted_at:string; decided_at:string|null; items:{medicineId:string;quantity:number}[];
};

export type OutstandingSale = {
  id: string;
  reference: string;
  posted_at: string;
  currency: string;
  total: string;
  paid: string;
  balance: string;
};
