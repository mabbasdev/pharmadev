import "server-only";
import { jsPDF } from "jspdf";
import { pdfPalette, pdfText, wrapPdfText } from "../pdf/design";

type Detail={label:string;value:string|null|undefined};
type ProfileDocument={
  id:string; type:"Seller"|"Delivery rider"; name:string; status:string;
  photo?:string; detailGroups:{title:string;fields:Detail[]}[]; stats?:Detail[];
};

const palette=pdfPalette();

export function personProfilePdf({id,type,name,status,photo,detailGroups,stats}:ProfileDocument){
  const doc=new jsPDF({unit:"mm",format:"a4"});
  const margin=15,width=180;
  doc.setProperties({title:`${type} profile · ${name}`,author:"PharmaDev"});
  pdfText(doc,11,palette.ink,true);doc.text("PharmaDev",margin,14);
  doc.setFillColor(palette.dark).roundedRect(margin,20,width,57,4,4,"F");
  doc.setFillColor(palette.lime).rect(22,27,12,1.1,"F");
  doc.setTextColor(palette.lime).setFont("helvetica","bold").setFontSize(9).text(`PHARMADEV  /  ${type.toUpperCase()}`,22,34);
  doc.setTextColor("#ffffff").setFontSize(20);
  const nameLines=doc.splitTextToSize(name,124) as string[];
  const clipped=nameLines.slice(0,2);
  if(nameLines.length>2)clipped[1]=clipped[1].replace(/.{0,3}$/,"")+"...";
  doc.text(clipped,22,47,{lineHeightFactor:1.15});
  doc.setFillColor(palette.lime).roundedRect(22,63,55,8,2,2,"F");
  doc.setTextColor(palette.dark).setFontSize(9).text(status,26,68.2);

  let pictured=false;
  if(photo){
    try{
      const {width:w,height:h,fileType}=doc.getImageProperties(photo);
      const ratio=Math.min(33/w,36/h);
      doc.addImage(photo,fileType,153+(33-w*ratio)/2,29+(36-h*ratio)/2,w*ratio,h*ratio);
      pictured=true;
    }catch{/* Fall back to initials if JPEG, PNG or WebP decoding fails. */}
  }
  if(!pictured){
    doc.setFillColor("#225946").roundedRect(153,29,33,36,4,4,"F");
    doc.setTextColor(palette.lime).setFontSize(22).text(name.trim().slice(0,2).toUpperCase(),169.5,50,{align:"center"});
  }

  let y=86;
  if(stats?.length){
    const tileWidth=(width-(stats.length-1)*3)/stats.length;
    stats.forEach(({label,value},i)=>{
      const x=margin+i*(tileWidth+3);
      doc.setFillColor(palette.pale).roundedRect(x,y,tileWidth,18,2,2,"F");
      doc.setTextColor(palette.muted).setFont("helvetica","normal").setFontSize(8).text(label,x+4,y+6);
      doc.setTextColor(palette.dark).setFont("helvetica","bold").setFontSize(13).text(value||"–",x+4,y+13);
    });
    y+=25;
  }

  for(const group of detailGroups){
    if(y>245){doc.addPage();y=20;}
    doc.setFont("helvetica","bold").setTextColor(palette.dark).setFontSize(12).text(group.title,margin,y);
    y+=6;
    const gap=4,cardWidth=(width-gap)/2;
    for(let offset=0;offset<group.fields.length;offset+=2){
      pdfText(doc,10,palette.ink);
      const cards=group.fields.slice(offset,offset+2).map(({label,value})=>({label,lines:wrapPdfText(doc,value||"—",cardWidth-8)}));
      const height=Math.max(...cards.map(card=>card.lines.length))*4.8+12;
      if(y+height>270){
        doc.addPage();
        y=20;
        pdfText(doc,11,palette.ink,true);
        doc.text(group.title,margin,y);
        y+=6;
      }
      cards.forEach(({label,lines},index)=>{
        const x=margin+index*(cardWidth+gap);
        doc.setFillColor(palette.pale).roundedRect(x,y,cardWidth,height,2,2,"F");
        pdfText(doc,8,palette.muted,true);doc.text(label,x+4,y+5);
        pdfText(doc,10,palette.ink);doc.text(lines,x+4,y+11,{lineHeightFactor:1.3});
      });
      y+=height+3;
    }
    y+=7;
  }
  for(let page=1;page<=doc.getNumberOfPages();page++){
    doc.setPage(page);
    doc.setDrawColor("#d8e5dd").line(margin,278,195,278);
    doc.setTextColor(palette.muted).setFont("helvetica","normal").setFontSize(8)
      .text(`PharmaDev  /  ${type} profile  /  ${id.slice(0,8).toUpperCase()}`,margin,285)
      .text(`Page ${page} of ${doc.getNumberOfPages()}`,195,285,{align:"right"});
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
