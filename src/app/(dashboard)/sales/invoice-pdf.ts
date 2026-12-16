import { invoiceRoundingAdjustment, invoiceUnits } from "@/lib/inventory/invoice-arithmetic";
import { formatCurrency, formatDate } from "@/lib/utils";
import { invoiceItemName, type InvoiceData } from "@/lib/inventory/invoices";

export async function buildInvoicePdf(data:InvoiceData, format:"modern"|"thermal", thermalWidth:number, monochrome=false) {
  if((data.salesInvoice||data.purchaseDocument)&&format==="modern"){
    const {buildSalesInvoicePdf}=await import("./sales-invoice-pdf");
    return buildSalesInvoicePdf(data,monochrome);
  }
  const { jsPDF } = await import("jspdf");
  const purchase=data.purchaseOrder===true;
  const receipt=data.goodsReceipt===true;
  const qr=data.shareUrl?await (await import("qrcode")).default.toDataURL(data.shareUrl,{margin:4,width:288,errorCorrectionLevel:"M"}):null;
  const modern=format==="modern";
  const width=modern?210:thermalWidth;
  const margin=modern?16:3;
  const usable=width-margin*2;
  const step=modern?5:3.8;
  const ink=monochrome?"#000000":"#10392e";
  const surface=monochrome?"#ffffff":"#f2f7f3";
  const detailColor=monochrome?"#000000":"#49625a";
  const size=modern?10:8;
  const money=(amount:string)=>formatCurrency(amount,data.currency);
  const settings=data.settings;
  const facts=[settings.address,settings.phone,settings.email,settings.website].filter(Boolean);
  const rounding=invoiceRoundingAdjustment(invoiceUnits(data.subtotal),data.net);
  const totals:[string,string][]=purchase?[["Grand total",money(data.total)]]:receipt?[
    ["Grand total",money(data.total)],
    ...(data.status==="Not applicable"?[]:[
      ["Paid",money(data.paid)] as [string,string],
      ["Credits",money(data.credited??"0")] as [string,string],
      ["Refunded",money(data.refunded)] as [string,string],
      ["Balance due",money(data.balance)] as [string,string]
    ]),
  ]:[
    ["Subtotal",money(data.subtotal)],
    ...(Number(data.discount)>0?[["Discount","-"+money(data.discount)] as [string,string]]:[]),
    ...(Number(rounding)>0?[["Rounding adjustment",money(rounding)] as [string,string]]:[]),
    [data.lines.some(line=>line.tax!==undefined)?"Tax by item":`Tax (${Number(data.taxRate)}%)`,money(data.tax)],[data.originalReference?"Total credit":"Grand total",money(data.total)],...(data.originalReference?[]:[["Paid",money(data.paid)] as [string,string]]),
    ...(data.originalReference||Number(data.refunded)>0?[[data.originalReference?"Payout":"Refunded",money(data.refunded)] as [string,string]]:[]),
    ...(!data.originalReference&&Number(data.credited)>0?[["Credited",money(data.credited!)] as [string,string]]:[]),
    ...(data.appliedCredit?[["Applied to balance",money(data.appliedCredit)] as [string,string]]:[]),
    ...(Number(data.change)>0?[["Cash change",money(data.change)] as [string,string]]:[]),
    ...(data.originalReference?[]:[["Balance due",money(data.balance)] as [string,string]]),
  ];
  const receiptLength=Math.min(297,Math.max(80,70+(qr?38:0)+totals.length*step+
    data.lines.reduce((length,line)=>length+11+(line.lot?4:0)+(line.supplier?8+Math.floor(line.supplier.length/14)*step:0)+Math.floor(invoiceItemName(line.name,line.type).length/(width===58?21:32))*step+(line.sku?step*2:0)+(Number(line.discount)>0?step*2:0)+(line.tax!==undefined?step*2:0),0)+
    [...facts,settings.merchant,settings.footer,data.customer,data.warehouse].reduce((length,value)=>length+Math.ceil(value.length/(width===58?26:38))*step,0)));
  const doc=new jsPDF({unit:"mm",format:modern?"a4":[width,receiptLength]});
  doc.setProperties({title:data.reference,author:settings.merchant,subject:receipt?"Goods receipt":purchase?"Purchase order":modern?"Sales invoice":"Thermal sales receipt"});
  let y=margin+4;
  const fit=(height:number)=>{
    if(y+height<doc.internal.pageSize.getHeight()-margin)return;
    doc.addPage(); y=margin+4;
  };
  function font(points=size,bold=false,color=ink) {
    doc.setTextColor(color).setFontSize(points).setFont("helvetica",bold?"bold":"normal");
  }
  function text(value:string,x=margin,align:"left"|"right"|"center"="left") {
    doc.text(value,x,y,{align});
  }
  function lines(value:string,available:number) {
    return doc.splitTextToSize(value,available) as string[];
  }
  function wrap(value:string,available=usable,centered=false) {
    if(!value)return;
    for(const line of lines(value,available)){fit(step);text(line,centered?width/2:margin,centered?"center":"left");y+=step;}
  }
  function divider() {
    fit(step);doc.setDrawColor(ink).setLineWidth(.25).line(margin,y,width-margin,y);y+=step;
  }
  function box(x:number,top:number,w:number,h:number,color=surface) {
    doc.setFillColor(color).roundedRect(x,top,w,h,2,2,"F");
  }

  if(modern){
    box(margin,y-3,12,12,ink);
    font(9,true,"#c9f15a");text("PD",margin+6,"center");
    font(10,true,detailColor);text((data.documentLabel||"Invoice").toUpperCase(),width-margin,"right");
    y+=7;font(20,true);text(data.reference,width-margin,"right");
    y+=7;font(9,false,detailColor);text(formatDate(data.date),width-margin,"right");
    y+=2;font(21,true);wrap(settings.merchant,usable*.58);
    font(9,false,detailColor);
    for(const fact of facts)wrap(fact,usable*.65);
    y+=4;divider();
    const gap=5,column=(usable-gap)/2,right=margin+column+gap;
    const names=lines(data.customer,column-7), warehouses=data.warehouse?lines(data.warehouse,column-7):[];
    const group=data.customerGroup?lines(data.customerGroup,column-7):[];
    const panelHeight=Math.max(31,(names.length+warehouses.length+group.length)*step+11);
    fit(panelHeight+step);
    box(margin,y,column,panelHeight);box(right,y,column,panelHeight);
    y+=6;font(9,true);text(receipt?"SUPPLIER / VENDOR":purchase?"SUPPLIER":"BILL TO",margin+4);text(purchase?"ORDER DETAILS":"PAYMENT DETAILS",right+4);
    y+=6;font(10,true);text(data.status,right+4);
    const rightLines=purchase||receipt?[data.currency]:[data.payment||"Payment method unavailable",data.currency];
    for(let index=0;index<rightLines.length;index++){
      const before=y;y+=step*(index+1);font(9,false,detailColor);text(rightLines[index],right+4);y=before;
    }
    for(const [index,line] of [...names,...group,...warehouses].entries()){
      font(9,index<names.length,index<names.length?ink:detailColor);text(line,margin+4);y+=step;
    }
    y+=Math.max(4,panelHeight-5-(names.length+group.length+warehouses.length)*step);
  }else{
    if(!monochrome){
      font(12,true);
      const height=lines(settings.merchant,usable-7).length*step+6;
      box(margin,y-4,usable,height,ink);
      font(12,true,"#ffffff");wrap(settings.merchant,usable-7,true);
      y+=4;
    }else{font(12,true);wrap(settings.merchant,usable,true);}
    font(8);for(const fact of facts)wrap(fact,usable,true);
    y+=2;divider();
    font(9,true);wrap((data.documentLabel||"Sales receipt").toUpperCase(),usable,true);
    font(8,true);wrap(data.reference,usable,true);
    font();wrap(formatDate(data.date),usable,true);
    wrap(data.customer);wrap(data.warehouse);
    divider();
  }

  if(data.originalReference){font();wrap(`Original invoice: ${data.originalReference}`);}
  const right=width-margin;
  function tableHeader() {
    fit(step*2);
    if(modern&&!monochrome){box(margin,y-4.5,usable,7,ink);font(8,true,"#fff");}
    else font(8,true);
    text("Medicine / item",margin+(modern?3:0));
    if(modern){text("Qty",right-58,"right");text(receipt?"Unit cost":"Unit price",right-32,"right");}
    text("Amount",right-(modern?3:0),"right");
    y+=step+2;
  }
  tableHeader();
  for(const [index,line] of data.lines.entries()){
    font(size,true);
    const names=lines(invoiceItemName(line.name,line.type),usable-(modern?71:21));
    const lot=line.lot?lines(`Lot ${line.lot}`,usable-(modern?71:21)):[];
    const itemWidth=Math.max(12,usable-(modern?71:21));
    const supplier=line.supplier?lines(line.supplier,itemWidth):[];
    const sku=line.sku?lines(`SKU ${line.sku}`,itemWidth):[];
    const charges=[
      ...(Number(line.discount)>0?lines(`Discount ${money(line.discount!)}`,itemWidth):[]),
      ...(line.tax!==undefined?lines(`Tax ${money(line.tax)} (${Number(line.taxRate??0)}%)`,itemWidth):[]),
    ];
    const height=(names.length+lot.length+supplier.length+sku.length+charges.length+(modern?0:1))*step+2;
    if(y+height>=doc.internal.pageSize.getHeight()-margin){fit(height);tableHeader();}
    if(modern&&index%2===0)doc.setFillColor(surface).rect(margin,y-3.7,usable,height,"F");
    font(size,true);text(money(line.amount),right-(modern?3:0),"right");
    if(modern){font(size);text(String(line.quantity),right-58,"right");text(money(line.unitPrice),right-32,"right");}
    for(const value of names){font(size,true);text(value,margin+(modern?3:0));y+=step;}
    for(const value of [...supplier,...sku,...lot,...charges]){font(size,false,detailColor);text(value,margin+(modern?3:0));y+=step;}
    if(!modern){font();text(`${line.quantity} x ${money(line.unitPrice)}`);y+=step;}
    y+=2;
  }

  const panel=modern?77:usable,start=right-panel;
  fit(totals.length*step+15);
  if(modern){y+=3;box(start,y-4,panel,totals.length*step+4);}
  else divider();
  for(const [label,value] of totals){
    const total=label==="Grand total"||label==="Total credit";
    font(total&&modern?11:size,total);
    text(label,start+(modern?4:0));text(value,right-(modern?4:0),"right");
    y+=step;
  }
  if(modern&&!purchase&&!monochrome){
    fit(23);y+=5;box(margin,y-4,usable,13,ink);
    font(10,true,"#c9f15a");text("PAYMENT STATUS",margin+4);
    font(11,true,"#fff");text(data.status,right-4,"right");y+=15;
  }else if(!modern){
    divider();font(8,true);text(data.status,width/2,"center");y+=step;
  }
  font(modern?9:8,false,detailColor);
  if(modern&&monochrome&&!purchase)wrap(data.status,usable,true);
  if(data.documentNote)wrap(data.documentNote,usable,true);
  wrap(settings.footer,usable,true);
  if(qr&&data.shareUrl){
    const qrSize=data.salesInvoice?20:modern?33:29;
    fit(qrSize+step+3);
    const left=data.salesInvoice?margin:(width-qrSize)/2;
    y+=2;
    doc.addImage(qr,"PNG",left,y,qrSize,qrSize);
    doc.link(left,y,qrSize,qrSize,{url:data.shareUrl});
    y+=qrSize+step;
    font(modern?9:8,true);
    if(!data.salesInvoice)doc.textWithLink("Open read-only document",width/2,y,{url:data.shareUrl,align:"center"});
  }
  return doc;
}

export async function downloadInvoice(data:InvoiceData, format:"modern"|"thermal", thermalWidth:number, monochrome=false) {
  const doc=await buildInvoicePdf(data,format,thermalWidth,monochrome);
  doc.save(`${data.reference}${monochrome?"-print":""}.pdf`);
}
