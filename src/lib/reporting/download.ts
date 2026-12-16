import "server-only";
import { jsPDF } from "jspdf";
import QRCode from "qrcode";
import ExcelJS from "exceljs";
import { pdfPalette, pdfText, wrapPdfText } from "../pdf/design";
import type { ReportTable } from "./format";

export async function reportDownload(format:"pdf"|"xlsx",filename:string,title:string,subtitle:string,table:ReportTable,summary:[string,number][]=[],footer=false,pdfPaper:"a3"|"a4"="a4",shareUrl?:string){
  const extension=format==="pdf"?"pdf":"xlsx";
  let bytes:Uint8Array;
  if(format==="xlsx"){
    const workbook=new ExcelJS.Workbook();
    workbook.creator="PharmaDev";
    const sheet=workbook.addWorksheet("Report");
    const titleRow=sheet.addRow([title]);
    const subtitleRow=sheet.addRow([subtitle]);
    for(const row of [titleRow,subtitleRow]) {
      if(table.columns.length>1)sheet.mergeCells(row.number,1,row.number,table.columns.length);
      row.height=row===titleRow?27:23;
      row.font={bold:row===titleRow,size:row===titleRow?16:10,color:{argb:row===titleRow?"FFFFFFFF":"FF49625A"}};
      row.fill={type:"pattern",pattern:"solid",fgColor:{argb:row===titleRow?"FF10392E":"FFF2F7F3"}};
      row.alignment={vertical:"middle",wrapText:true};
    }
    if(shareUrl)sheet.addRow([{text:"Read-only supplier history",hyperlink:shareUrl}]);
    if(!footer)for(const [label,value] of summary)sheet.addRow([label,value]);
    sheet.addRow([]);
    const header=sheet.addRow(table.columns);
    header.font={bold:true,color:{argb:"FFFFFFFF"}};
    header.fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF10392E"}};
    header.height=27;header.alignment={wrapText:true,vertical:"middle"};
    sheet.columns.forEach((column,index)=>{column.width=Math.max(15,Math.min(35,(table.columns[index]?.length??12)+10));});
    const reference=table.columns.indexOf("Reference")+1;
    for(const [index,values] of table.rows.entries()){
      const row=sheet.addRow(values);
      if(row.number%2===0)row.fill={type:"pattern",pattern:"solid",fgColor:{argb:"FFF2F7F3"}};
      const link=table.links?.[index];
      if(reference&&link){const cell=row.getCell(reference);cell.value={text:String(values[reference-1]),hyperlink:link};cell.font={underline:true,color:{argb:"FF225946"}};}
      row.eachCell((cell,column)=>{
        cell.alignment={vertical:"top",wrapText:true};
        if(typeof cell.value==="number")
          cell.numFmt=countColumn(table.columns[column-1])?"#,##0":"#,##0.00##";
      });
    }
    if(footer&&summary.length){sheet.addRow([]);sheet.addRow(["Report totals"]).font={bold:true};for(const item of summary)sheet.addRow(item);}
    sheet.views=[{state:"frozen",ySplit:header.number}];
    sheet.autoFilter={from:{row:header.number,column:1},to:{row:header.number,column:table.columns.length}};
    bytes=new Uint8Array(await workbook.xlsx.writeBuffer());
  }else{
    const doc=await buildReportPdf(title,subtitle,table,summary,pdfPaper,shareUrl);
    bytes=new Uint8Array(doc.output("arraybuffer"));
  }
  return new Response(Uint8Array.from(bytes).buffer,{headers:{
    "Content-Type":format==="pdf"?"application/pdf":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition":`attachment; filename="${filename}.${extension}"`,"Cache-Control":"private, no-store",
  }});
}

const countColumn=(label:string)=>/^(Units.*|Net units|Available stock|On hand|Saleable|In transit|Dated lots|Entries|Quantity change|Originally received|Linked medicines|Receipts|Movements)$/i.test(label);
const numericColumn=(label:string)=>countColumn(label)||/^(Discount|Debit|Credit|Balance|Rate|Tax|Amount|Refund|.*price|.*cost|.*revenue|.*due|.*credit|.*amount)/i.test(label);

export async function buildReportPdf(title:string,subtitle:string,table:ReportTable,summary:[string,number][]=[],paper:"a3"|"a4"="a4",shareUrl?:string){
  const profile=table.columns.join(",")==="Field,Value";
  const supplierProfile=profile&&table.rows[0]?.[0]==="Supplier";
  const heroTitle=supplierProfile?String(table.rows[0][1]??title):title;
  const heroSubtitle=supplierProfile
    ? [title,subtitle.replace(/^[^·]+(?: · )?/,"")].filter(Boolean).join(" · ")
    : subtitle;
  const doc=new jsPDF({orientation:profile?"portrait":"landscape",unit:"mm",format:paper});
  const palette=pdfPalette();
  const m=12,right=doc.internal.pageSize.getWidth()-m,w=right-m;
  const bottom=doc.internal.pageSize.getHeight()-16;
  const font=(size:number,bold=false,color=palette.ink)=>pdfText(doc,size,color,bold);
  const wrap=(value:string,available:number)=>wrapPdfText(doc,value,available);
  const rule=(y:number)=>doc.setDrawColor(palette.rule).setLineWidth(.2).line(m,y,right,y);
  const qr=shareUrl?await QRCode.toDataURL(shareUrl,{margin:2,width:250}):undefined;
  doc.setProperties({title,author:"PharmaDev",subject:subtitle});
  let y=12;

  function heading(initial:boolean) {
    font(10,true);doc.text("PharmaDev",m,14);
    if(!initial){
      font(9,true);
      doc.text(wrap(title,w*.7),right,14,{align:"right"});
      y=22+Math.max(0,wrap(title,w*.7).length-1)*4;
      rule(y-3);
      return;
    }
    const textWidth=w-(qr?30:10);
    font(17,true);const titleLines=wrap(heroTitle,textWidth);
    font(9);const subtitleLines=wrap(heroSubtitle,textWidth);
    const heroHeight=Math.max(qr?25:20,11+titleLines.length*6+subtitleLines.length*4);
    doc.setFillColor(palette.dark).roundedRect(m,20,w,heroHeight,2.5,2.5,"F");
    doc.setFillColor(palette.lime).rect(m+5,24,9,1,"F");
    font(17,true,palette.white);
    doc.text(titleLines,m+5,32,{lineHeightFactor:1});
    font(9,false,"#deeee5");
    doc.text(subtitleLines,m+5,32+titleLines.length*6,{lineHeightFactor:1.2});
    if(qr&&shareUrl){
      doc.addImage(qr,"PNG",right-22,23,19,19);
      doc.link(right-22,23,19,19,{url:shareUrl});
    }
    y=20+heroHeight+6;
  }
  function nextPage(){doc.addPage();heading(false);}
  heading(true);
  if(summary.length){
    const n=Math.min(4,summary.length),gap=3,tile=(w-gap*(n-1))/n;
    const fmt=(label:string,value:number)=>new Intl.NumberFormat("en",{
      minimumFractionDigits:countColumn(label)?0:2,maximumFractionDigits:countColumn(label)?0:4
    }).format(value);
    for(let i=0;i<summary.length;i+=n){
      font(8,true);
      const batch=summary.slice(i,i+n).map(([label,value])=>({lines:wrap(label,tile-6),label,value}));
      const labelHeight=Math.max(...batch.map(item=>item.lines.length))*3.4;
      const h=labelHeight+12;
      if(y+h>bottom)nextPage();
      for(const [j,{lines,label,value}] of batch.entries()){
        const x=m+j*(tile+gap);
        const accent=/^(Closing balance|Net revenue|Net purchase cost|Pending to receive|Expired units)/i.test(label);
        doc.setFillColor(accent?"#e5f2d9":palette.pale).roundedRect(x,y,tile,h,2,2,"F");
        font(8,true,palette.muted);doc.text(lines,x+3,y+5,{lineHeightFactor:1.2});
        font(12,true);doc.text(fmt(label,value),x+3,y+labelHeight+8);
      }
      y+=h+3;
    }
    y+=2;
  }
  if(profile){
    const span=(w-4)/2;
    const fieldGroups=supplierProfile
      ? [["Contact",table.rows.slice(1,5)],["Licensing and tax",table.rows.slice(5)]] as const
      : [["Details",table.rows]] as const;
    for(const [heading,fields] of fieldGroups){
      if(y+27>bottom)nextPage();
      font(11,true);doc.text(heading,m,y+4);
      y+=8;
      for(let index=0;index<fields.length;index+=2){
        font(10);
        const group=fields.slice(index,index+2).map(([label,value])=>({label:String(label),lines:wrap(String(value||"—"),span-8)}));
        const h=Math.max(...group.map(row=>row.lines.length))*4.3+15;
        if(y+h>bottom)nextPage();
        group.forEach(({label,lines},i)=>{
          const x=m+i*(span+4);
          doc.setFillColor(palette.pale).roundedRect(x,y,span,h,2,2,"F");
          font(8,true,palette.muted);doc.text(label,x+4,y+6);
          font(10,true);doc.text(lines,x+4,y+12,{lineHeightFactor:1.2});
        });
        y+=h+4;
      }
      y+=3;
    }
  }else if(table.columns.length){
    const bodySize=table.columns.length>10?7.5:8.25,step=3.65;
    const minimums:number[]=[];
    const preferences=table.columns.map((label,i)=>{
      font(bodySize,true);
      const header=Math.max(...label.split(/\s+/).map(word=>doc.getTextWidth(word)));
      font(bodySize,label==="Reference");
      const values=table.rows.slice(0,150).map(row=>String(row[i]??"—"));
      const words=/^(Reference|Receipt|Return|SKU|Invoice|Currency)$/i.test(label)||numericColumn(label)
        ? values : values.flatMap(value=>value.split(/\s+/));
      const minimum=Math.max(10,header+4.5,...words.map(word=>Math.min(53,doc.getTextWidth(word))+4.5));
      minimums.push(minimum);
      return Math.max(4,Math.min(59,Math.max(header,...values.map(value=>doc.getTextWidth(value))))+5-minimum);
    });
    const minimumWidth=minimums.reduce((a,b)=>a+b,0);
    const preferenceWidth=preferences.reduce((a,b)=>a+b,0);
    const widths=minimums.map((min,i)=>minimumWidth>=w?min*w/minimumWidth:min+(w-minimumWidth)*preferences[i]/preferenceWidth);
    const starts=widths.map((_,i)=>m+widths.slice(0,i).reduce((a,b)=>a+b,0));
    const rightAligned=table.columns.map(numericColumn);
    function put(lines:string[],i:number,at:number){
      const right=rightAligned[i];
      doc.text(lines,starts[i]+(right?widths[i]-2:2),at,{align:right?"right":"left",lineHeightFactor:step*72/(25.4*bodySize)});
    }
    function labels(){
      font(bodySize,true);
      const headings=table.columns.map((label,i)=>wrap(label,widths[i]-4));
      const h=3+Math.max(...headings.map(lines=>lines.length))*step;
      doc.setFillColor(palette.dark).roundedRect(m,y,w,h,1,1,"F");
      font(bodySize,true,palette.white);
      headings.forEach((lines,i)=>put(lines,i,y+3.8));
      y+=h;
    }
    font(11,true);
    doc.text("Details",m,y+2);
    font(8,false,palette.muted);
    doc.text(`${table.rows.length.toLocaleString("en")} records`,right,y+2,{align:"right"});
    y+=6;
    labels();
    if(!table.rows.length){
      doc.setFillColor(palette.pale).roundedRect(m,y+2,w,19,2,2,"F");
      font(10,true);doc.text(wrap(table.emptyMessage??"No activity in this period.",w-10),m+5,y+13);
    }
    const reference=table.columns.indexOf("Reference");
    for(const [index,row] of table.rows.entries()){
      font(bodySize);
      const cells=table.columns.map((_,i)=>wrap(String(row[i]??"—"),widths[i]-4));
      const length=Math.max(...cells.map(lines=>lines.length));
      let offset=0;
      while(offset<length){
        const remaining=length-offset;
        if(y+remaining*step+2>bottom&&remaining*step+2<bottom-50){nextPage();labels();}
        const count=Math.min(remaining,Math.floor((bottom-y-2)/step));
        if(count<1){nextPage();labels();continue;}
        const h=count*step+2;
        if(index%2===0)doc.setFillColor(palette.pale).rect(m,y,w,h,"F");
        cells.forEach((lines,i)=>{
          const link=i===reference?table.links?.[index]:undefined;
          font(bodySize,i===reference,link?"#225946":palette.ink);
          const chunk=lines.slice(offset,offset+count);
          const pill=offset===0&&lines.length===1&&/status|shipment/i.test(table.columns[i])&&row[i]!=null
            &&doc.getTextWidth(lines[0])+2<=widths[i]-4;
          if(pill){
            const value=lines[0];
            const pending=/pending|low stock|overdue/i.test(value);
            doc.setFillColor(pending?"#fcf1d6":"#e5f2d9").roundedRect(starts[i]+1.25,y+.9,doc.getTextWidth(value)+2.5,4,1,1,"F");
            font(bodySize,false,pending?"#815108":palette.ink);
          }
          if(chunk.length)put(chunk,i,y+3.8);
          if(chunk.length&&link)doc.link(starts[i]+2,y,widths[i]-4,h,{url:link});
        });
        y+=h;
        rule(y);
        offset+=count;
      }
    }
  }
  for(let page=1;page<=doc.getNumberOfPages();page++){
    doc.setPage(page);
    rule(bottom+4);
    font(8,false,palette.muted);
    doc.text("PharmaDev",m,bottom+9);
    doc.text(`Page ${page} of ${doc.getNumberOfPages()}`,right,bottom+9,{align:"right"});
  }
  return doc;
}
