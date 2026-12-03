export type DeliveryLocation = { address: string; lat: string|number|null; lng: string|number|null };

export function mapsDirections(location:DeliveryLocation) {
  const destination=location.lat!==null&&location.lng!==null ? `${location.lat},${location.lng}` : location.address;
  if(!destination)return "";
  const params=new URLSearchParams({api:"1",destination,dir_action:"navigate",travelmode:"driving"});
  return `https://www.google.com/maps/dir/?${params}`;
}
