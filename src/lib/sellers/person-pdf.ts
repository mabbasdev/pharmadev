import "server-only";
import { jsPDF } from "jspdf";

type Detail={label:string;value:string|null|undefined};
type ProfileDocument={
  id:string; type:"Seller"|"Delivery rider"; name:string; status:string;
  photo?:string; detailGroups:{title:string;fields:Detail[]}[]; stats?:Detail[];
};

const ink="#10382d",primary="#225946",muted="#50645b",canvas="#f0f5f2",bright="#d6ed9b";

export function personProfilePdf({id,type,name,status,photo,detailGroups,stats}:ProfileDocument){
  const doc=new jsPDF({unit:"mm",format:"a4"});
  const margin=15,width=180;
  doc.setProperties({title:`${type} profile · ${name}`,author:"PharmaDev"});
  doc.setFillColor(ink).roundedRect(margin,15,width,57,4,4,"F");
  doc.setFillColor(bright).rect(22,22,12,1.1,"F");
  doc.setTextColor(bright).setFont("helvetica","bold").setFontSize(9).text(`PHARMADEV  /  ${type.toUpperCase()}`,22,29);
  doc.setTextColor("#ffffff").setFontSize(20);
  const nameLines=doc.splitTextToSize(name,124) as string[];
  const clipped=nameLines.slice(0,2);
  if(nameLines.length>2)clipped[1]=clipped[1].replace(/.{0,3}$/,"")+"...";
  doc.text(clipped,22,42,{lineHeightFactor:1.15});
  doc.setFillColor(bright).roundedRect(22,58,55,8,2,2,"F");
  doc.setTextColor(ink).setFontSize(9).text(status,26,63.2);

  let pictured=false;
  if(photo){
    try{
      const {width:w,height:h,fileType}=doc.getImageProperties(photo);
      const ratio=Math.min(33/w,36/h);
      doc.addImage(photo,fileType,153+(33-w*ratio)/2,24+(36-h*ratio)/2,w*ratio,h*ratio);
      pictured=true;
    }catch{/* Fall back to initials if JPEG, PNG or WebP decoding fails. */}
  }
  if(!pictured){
    doc.setFillColor(primary).roundedRect(153,24,33,36,4,4,"F");
    doc.setTextColor(bright).setFontSize(22).text(name.trim().slice(0,2).toUpperCase(),169.5,45,{align:"center"});
  }

  let y=81;
  if(stats?.length){
    const tileWidth=(width-(stats.length-1)*3)/stats.length;
    stats.forEach(({label,value},i)=>{
      const x=margin+i*(tileWidth+3);
      doc.setFillColor(canvas).roundedRect(x,y,tileWidth,18,2,2,"F");
      doc.setTextColor(muted).setFont("helvetica","normal").setFontSize(8).text(label,x+4,y+6);
      doc.setTextColor(ink).setFont("helvetica","bold").setFontSize(13).text(value||"–",x+4,y+13);
    });
    y+=25;
  }

  for(const group of detailGroups){
    if(y>245){doc.addPage();y=20;}
    doc.setFont("helvetica","bold").setTextColor(ink).setFontSize(12).text(group.title,margin,y);
    y+=6;
    for(const {label,value} of group.fields){
      doc.setFont("helvetica","normal").setFontSize(10);
      const lines=doc.splitTextToSize(value||"–",111) as string[];
      const height=Math.max(12,lines.length*5+5);
      if(y+height>270){doc.addPage();y=20;}
      doc.setFillColor(canvas).roundedRect(margin,y,width,height,1.5,1.5,"F");
      doc.setFont("helvetica","bold").setFontSize(9).setTextColor(muted).text(label,margin+5,y+7);
      doc.setFont("helvetica","normal").setFontSize(10).setTextColor(ink).text(lines,76,y+7,{lineHeightFactor:1.35});
      y+=height+2;
    }
    y+=7;
  }
  for(let page=1;page<=doc.getNumberOfPages();page++){
    doc.setPage(page);
    doc.setDrawColor("#d8e5dd").line(margin,278,195,278);
    doc.setTextColor(muted).setFont("helvetica","normal").setFontSize(8)
      .text(`PharmaDev  /  ${type} profile  /  ${id.slice(0,8).toUpperCase()}`,margin,285)
      .text(String(page),195,285,{align:"right"});
  }
  return new Response(doc.output("arraybuffer"),{headers:{
    "Content-Type":"application/pdf","Content-Disposition":`attachment; filename="${type==="Seller"?"seller":"rider"}-${id.slice(0,8)}.pdf"`,
    "Cache-Control":"private, no-store",
  }});
}

export async function profilePhotoForPdf(url:string|null){
  if(!url)return undefined;
  try{
    const asset=new URL(url);
    if(asset.protocol!=="https:"||asset.hostname!=="ik.imagekit.io"||asset.port||asset.username||asset.password||
      !/^\/[^/]+\/pharmadev\/distributors\/[\w-]+\/profiles\/[\w-]+\/avatar\/[\w%-]+\.(?:jpe?g|png|webp)$/i.test(asset.pathname))return undefined;
    asset.searchParams.set("tr","w-180,h-180,c-at_max,f-jpg,q-80");
    const response=await fetch(asset,{redirect:"error",signal:AbortSignal.timeout(2500)});
    if(!response.ok||!response.body||response.headers.get("content-type")?.split(";")[0]!=="image/jpeg")return undefined;
    const chunks:Uint8Array[]=[];
    const reader=response.body.getReader();
    let size=0;
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>256*1024){await reader.cancel();return undefined;}
      chunks.push(value);
    }
    return `data:image/jpeg;base64,${Buffer.concat(chunks).toString("base64")}`;
  }catch{return undefined;}
}
