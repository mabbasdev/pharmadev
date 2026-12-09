import { z } from "zod";
import { jsPDF } from "jspdf";
import { developmentConnection } from "@/lib/db/development";
import { deliveryAccess,readRiders } from "@/lib/inventory/delivery-directory";

export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
  const {id}=await params;
  if(!z.uuid().safeParse(id).success||!await deliveryAccess("/delivery/riders"))return new Response(null,{status:404});
  const {sql,distributor}=developmentConnection();
  const [[rider],images]=await Promise.all([readRiders(id),sql`
    SELECT i.mime,encode(i.image_data,'base64') AS image FROM delivery_rider_images i JOIN distributors d ON d.id=i.distributor_id
    WHERE d.code=${distributor} AND i.rider_id=${id} AND i.slot='photo'`]);
  if(!rider)return new Response(null,{status:404});
  const doc=new jsPDF({unit:"mm",format:"a4"});
  const ink="#164e3c";
  doc.setProperties({title:"Delivery rider profile",author:"PharmaDev"});
  doc.setFillColor(ink).roundedRect(13,14,184,47,3,3,"F");
  doc.setTextColor("#ffffff").setFont("helvetica","normal").setFontSize(10).text("PHARMADEV DELIVERY",19,25);
  if(images[0]){
    try{
      const photo=`data:${images[0].mime};base64,${images[0].image}`;
      const properties=doc.getImageProperties(photo);
      const ratio=Math.min(29/properties.width,34/properties.height);
      doc.addImage(photo,properties.fileType,161,20,properties.width*ratio,properties.height*ratio);
    }catch{}
  }
  doc.setFont("helvetica","bold").setFontSize(18);
  doc.text(doc.splitTextToSize(rider.name,135),19,37,{maxWidth:135});
  doc.setFontSize(9).text(rider.verified?"VERIFIED BY WORKSPACE":"UNVERIFIED",19,54);
  const fields=[
    ["Availability",rider.active?"Available":"Inactive"],["Phone",rider.phone],["Email",rider.email],
    ["Address",rider.address],["Vehicle",rider.vehicle],["License expiry",rider.license_expires_on],
    ["Delivered orders",String(rider.delivered)],
  ];
  let y=72;
  for(const [index,[label,value]] of fields.entries()){
    doc.setFontSize(10).setFont("helvetica","normal");
    const lines=doc.splitTextToSize(value||"—",113) as string[];
    const height=Math.max(10,lines.length*5+3);
    if(y+height>275){doc.addPage();y=20;}
    if(index%2===0)doc.setFillColor("#edf4ef").roundedRect(13,y-5,184,height,1,1,"F");
    doc.setTextColor(ink).setFont("helvetica","bold").text(label!,19,y+1);
    doc.setFont("helvetica","normal").text(lines,77,y+1,{lineHeightFactor:1.35});
    y+=height;
  }
  doc.setDrawColor(ink).line(13,280,197,280);
  doc.setFontSize(9).text("PharmaDev · Delivery rider profile",105,286,{align:"center"});
  return new Response(doc.output("arraybuffer"),{headers:{
    "Content-Type":"application/pdf","Content-Disposition":`attachment; filename="rider-${id.slice(0,8)}.pdf"`,
    "Cache-Control":"private, no-store",
  }});
}
