const scale=BigInt(10000);

export function invoiceUnits(value:string){
  const [whole,fraction=""]=value.replace(/^-/,"").split(".");
  const units=BigInt(whole||"0")*scale+BigInt(fraction.slice(0,4).padEnd(4,"0"));
  return value.startsWith("-")?-units:units;
}
export function invoiceAmount(units:bigint){
  const absolute=units<0?-units:units;
  return `${units<0?"-":""}${absolute/scale}.${String(absolute%scale).padStart(4,"0")}`;
}
export function lineGross(rate:string,quantity:number){
  return invoiceUnits(rate)*BigInt(quantity);
}
export function invoiceDiscount(gross:bigint, net:string){
  const difference=gross-invoiceUnits(net);
  return invoiceAmount(difference>0?difference:BigInt(0));
}

export function invoiceRoundingAdjustment(gross: bigint, net: string) {
  const difference = invoiceUnits(net) - gross;
  return invoiceAmount(difference > BigInt(0) ? difference : BigInt(0));
}
