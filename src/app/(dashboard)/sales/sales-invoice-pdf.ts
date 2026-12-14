import type { InvoiceData } from "@/lib/inventory/invoices";
import { pharmaDevUrl, salesInvoiceDisplay, salesInvoiceQrOptions, warrantyInvoiceLabel } from "@/lib/inventory/sales-invoice-display";

export async function buildSalesInvoicePdf(data:InvoiceData){
  const {jsPDF}=await import("jspdf");
  const qr=data.shareUrl?await (await import("qrcode")).default.toDataURL(data.shareUrl,salesInvoiceQrOptions):null;
  const doc=new jsPDF({unit:"mm",format:"a4"});
  const view=salesInvoiceDisplay(data);
  const ink="#164e3c", pale="#edf4ef", margin=12, right=198, usable=186;
  const warranty=data.salesInvoice&&data.pricingTier==="warranty";
  const ordinaryBottom=qr?262:280;
  let bottom=warranty?Math.min(ordinaryBottom,262):ordinaryBottom;
  let y=15;
  const font=(size:number,bold=false,color="#182421")=>doc.setFont("helvetica",bold?"bold":"normal").setFontSize(size).setTextColor(color);
  function wrap(value:string,width:number):string[]{
    return doc.splitTextToSize(value.replaceAll("—","–"),width) as string[];
  }
  function lines(value:string,x:number,at:number,width:number,step=4){
    const text=wrap(value,width);
    text.forEach((line,i)=>doc.text(line,x,at+i*step));
    return at+Math.max(1,text.length)*step;
  }
  function fit(height:number){
    if(y+height<=bottom)return false;
    doc.addPage();y=16;bottom=ordinaryBottom;return true;
  }
  function block(title:string,x:number,top:number,width:number,rows:string[][]){
    doc.setFillColor(ink).rect(x,top,width,6,"F");
    font(9,true,"#ffffff");doc.text(title,x+2,top+4.2);
    return facts(rows,x+2,top+11,width-4);
  }
  function facts(rows:string[][],x:number,top:number,width:number){
    let pos=top;
    for(const [label,value] of rows){
      font(8,true);const labelEnd=lines(label,x,pos,width*.43);
      font(8);pos=Math.max(labelEnd,lines(value,x+width*.44,pos,width*.55));
    }
    return pos;
  }
  doc.setProperties({title:data.reference,author:data.settings.merchant,subject:view.title});
  if(data.settings.logo){
    try{
      const image=new Image();
      image.crossOrigin="anonymous";
      image.src=data.settings.logo;
      await Promise.race([image.decode(),new Promise((_,reject)=>setTimeout(()=>reject(new Error("Logo unavailable")),3500))]);
      const ratio=Math.min(35/image.naturalWidth,13/image.naturalHeight);
      doc.addImage(image, data.settings.logo.toLowerCase().includes(".png")?"PNG":"JPEG", margin,y-2,image.naturalWidth*ratio,image.naturalHeight*ratio);
      y+=15;
    }catch{}
  }
  font(15,true,ink);
  let left=lines(data.settings.merchant,margin,y,98,5.4);
  font(9);
  for(const value of [data.settings.address,data.settings.phone,data.settings.email,data.settings.website].filter(Boolean)){
    left=lines(value,margin,left+1,98);
  }
  font(17,true,ink);doc.text(view.title,120,17);
  const rightEnd=facts(view.invoice,120,23,78);
  y=Math.max(left,rightEnd)+3;
  doc.setDrawColor(ink).setLineWidth(.45).line(margin,y,right,y);
  y+=5;
  y=Math.max(block(view.counterpartyTitle.toUpperCase(),margin,y,90,view.customer),block(view.contextTitle.toUpperCase(),108,y,90,view.delivery))+6;
  const widths=data.purchaseDocument?[8,22,51,21,17,11,26,31]:view.headlines.length===10?[7,17,36,17,15,9,20,20,23,23]:[8,21,43,19,16,10,23,22,29];
  const scale=usable/widths.reduce((sum,n)=>sum+n,0);
  const columns=widths.map(n=>n*scale);
  function tableHeader(){
    doc.setFillColor(ink).rect(margin,y,usable,7,"F");
    font(8,true,"#ffffff");
    let x=margin;
    view.headlines.forEach((value,i)=>{doc.text(value,x+1.1,y+4.7);x+=columns[i];});
    y+=7;
  }
  tableHeader();
  for(const [i,row] of view.lines.entries()){
    font(8);
    const cells=row.map((value,j)=>value.split("\n").flatMap(line=>wrap(line,columns[j]-2.2)));
    const height=Math.max(...cells.map(cell=>cell.length))*3.7+2.4;
    if(fit(height))tableHeader();
    if(i%2===0)doc.setFillColor(pale).rect(margin,y,usable,height,"F");
    let x=margin;
    cells.forEach((cell,j)=>{
      cell.forEach((value,k)=>doc.text(value,x+1.1,y+3.8+k*3.7));
      x+=columns[j];
    });
    y+=height;
  }
  fit(view.moneyRows.length*5+18);
  y+=8;
  const totalsStart=y;
  font(12,true,ink);y=lines(data.status,margin,y,78,5);
  if(view.statusDetail){font(9);y=lines(view.statusDetail,margin,y+2,78);}
  if(data.documentNote){font(9);y=lines(data.documentNote,margin,y+2,78);}
  const totalsEnd=block("TOTALS",99,totalsStart-4,99,view.moneyRows);
  y=Math.max(y,totalsEnd)+8;
  const footer=[
    view.terms.length?(view.reverseNote):"",
    data.settings.footer,
  ].filter(Boolean);
  font(9);
  fit(footer.reduce((height,value)=>height+wrap(value,usable).length*4,0)+8);
  for(const value of footer){for(const line of wrap(value,usable)){doc.text(line,105,y,{align:"center"});y+=4;}}
  doc.textWithLink("Issued by PharmaDev",105,y+2,{url:pharmaDevUrl,align:"center"});
  if(qr&&data.shareUrl){
    const size=20, top=267;
    doc.addImage(qr,"PNG",margin,top,size,size);
    doc.link(margin,top,size,size,{url:data.shareUrl});
  }
  bottom=280;
  if(view.terms.length){
    if(doc.getNumberOfPages()%2===0)doc.addPage();
    doc.addPage();
    y=18;
    font(16,true,ink);y=lines(`${view.title} · Reverse side`,margin,y,usable,6);
    font(9);y=lines(data.reference,margin,y,usable)+5;
    for(const [title,value] of view.terms){
      fit(16);doc.setFillColor(ink).rect(margin,y-4,usable,7,"F");
      font(10,true,"#ffffff");doc.text(title,margin+2,y+.7);
      y+=9;font(10);
      for(const line of wrap(value,usable-4)){fit(5);doc.text(line,margin+2,y);y+=4.5;}
      y+=8;
    }
  }
  if(warranty){
    doc.setPage(1);
    doc.setFillColor(pale).setDrawColor(ink).roundedRect(37,270,161,12,2,2,"FD");
    font(10,true,ink);
    doc.text(warrantyInvoiceLabel,117.5,277.5,{align:"center"});
  }
  const pages=doc.getNumberOfPages();
  for(let page=1;page<=pages;page++){
    doc.setPage(page);font(8,false,"#536572");
    doc.text(`${page} / ${pages}`,right,289,{align:"right"});
  }
  return doc;
}

export async function downloadSalesInvoice(data:InvoiceData){
  const doc=await buildSalesInvoicePdf(data);
  doc.save(`${data.reference}.pdf`);
}
