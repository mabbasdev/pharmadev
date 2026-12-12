import "server-only";
import { jsPDF } from "jspdf";
import QRCode from "qrcode";
import ExcelJS from "exceljs";
import type { ReportTable } from "./format";

export async function reportDownload(format:"pdf"|"xlsx",filename:string,title:string,subtitle:string,table:ReportTable,summary:[string,number][]=[],footer=false,pdfPaper:"a3"|"a4"="a4",shareUrl?:string){
  const extension=format==="pdf"?"pdf":"xlsx";
  let bytes:Uint8Array;
  if(format==="xlsx"){
    const workbook=new ExcelJS.Workbook();
    workbook.creator="PharmaDev";
    const sheet=workbook.addWorksheet("Report");
    sheet.addRow([title]);sheet.addRow([subtitle]);
    if(shareUrl)sheet.addRow([{text:"Read-only supplier history",hyperlink:shareUrl}]);
    if(!footer)for(const [label,value] of summary)sheet.addRow([label,value]);
    sheet.addRow([]);
    const header=sheet.addRow(table.columns);
    header.font={bold:true,color:{argb:"FFFFFFFF"}};
    header.fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF003032"}};
    sheet.columns.forEach((column,index)=>{column.width=Math.max(15,Math.min(35,(table.columns[index]?.length??12)+10));});
    const reference=table.columns.indexOf("Reference")+1;
    for(const [index,values] of table.rows.entries()){
      const row=sheet.addRow(values);
      if(row.number%2===0)row.fill={type:"pattern",pattern:"solid",fgColor:{argb:"FFF0F5F5"}};
      const link=table.links?.[index];
      if(reference&&link){const cell=row.getCell(reference);cell.value={text:String(values[reference-1]),hyperlink:link};cell.font={underline:true,color:{argb:"FF0A6768"}};}
      row.eachCell((cell,column)=>{if(typeof cell.value==="number")
        cell.numFmt=/^(Units sold|Units returned|Net units|Available stock)$/.test(table.columns[column-1])?"#,##0":"#,##0.00##";});
    }
    if(footer&&summary.length){sheet.addRow([]);sheet.addRow(["Report totals"]).font={bold:true};for(const item of summary)sheet.addRow(item);}
    sheet.views=[{state:"frozen",ySplit:header.number}];
    sheet.autoFilter={from:{row:header.number,column:1},to:{row:header.number,column:table.columns.length}};
    bytes=new Uint8Array(await workbook.xlsx.writeBuffer());
  }else{
    const doc=new jsPDF({orientation:"landscape",unit:"mm",format:pdfPaper});
    const margin=12,width=doc.internal.pageSize.getWidth()-2*margin,height=doc.internal.pageSize.getHeight();
    const colWidth=width/table.columns.length;
    const qr=shareUrl?await QRCode.toDataURL(shareUrl,{margin:2,width:250}):undefined;
    let y=0;
    function heading(initial:boolean){
      doc.setFillColor("#003032").roundedRect(margin,10,width,20,2,2,"F");
      doc.setTextColor("#ffffff").setFont("helvetica","bold").setFontSize(16).text(title,margin+4,18,{maxWidth:width-(qr?34:8)});
      doc.setFontSize(9).text(subtitle,margin+4,25,{maxWidth:width-(qr?34:8)});
      if(qr&&shareUrl){doc.addImage(qr,"PNG",margin+width-19,10.5,18,18);doc.link(margin+width-19,10.5,18,18,{url:shareUrl});}
      doc.setTextColor("#003032");y=38;
      if(initial&&!footer&&summary.length){
        doc.setFontSize(9);
        const summaryWidth=width/summary.length;
        summary.forEach(([label,value],index)=>{
          const x=margin+index*summaryWidth;
          doc.setFillColor("#eff4f4").roundedRect(x,32,summaryWidth-2,14,1,1,"F");
          doc.text(label,x+2,37);
          doc.text(new Intl.NumberFormat("en",{minimumFractionDigits:2,maximumFractionDigits:4}).format(value),x+2,42);
        });
        y=52;
      }
      doc.setFont("helvetica","bold").setFontSize(8);
      const labels=table.columns.map(label=>doc.splitTextToSize(label,colWidth-4) as string[]);
      const headerHeight=4+Math.max(...labels.map(label=>label.length))*3.4;
      doc.setFillColor("#003032").rect(margin,y,width,headerHeight,"F");
      doc.setTextColor("#ffffff");
      labels.forEach((lines,i)=>doc.text(lines,margin+i*colWidth+2,y+4.2,{lineHeightFactor:1.2}));
      y+=headerHeight; doc.setTextColor("#003032").setFont("helvetica","normal").setFontSize(8);
    }
    heading(true);
    for(const [index,row] of table.rows.entries()){
      const cells=row.map(cell=>doc.splitTextToSize(String(cell??"—"),colWidth-4) as string[]);
      const rowHeight=4+Math.max(...cells.map(cell=>cell.length))*3.4;
      if(y+rowHeight>height-14){doc.addPage();heading(false);}
      if(index%2===0)doc.setFillColor("#eff4f4").rect(margin,y,width,rowHeight,"F");
      cells.forEach((lines,i)=>{
        const x=margin+i*colWidth+2,link=table.columns[i]==="Reference"?table.links?.[index]:null;
        doc.setTextColor(link?"#0a6768":"#003032").text(lines,x,y+4,{lineHeightFactor:1.2});
        if(link)doc.link(x,y,colWidth-4,rowHeight,{url:link});
      });
      y+=rowHeight;
    }
    if(!table.rows.length){doc.text(table.emptyMessage??"No activity in this period.",margin+2,y+8);y+=12;}
    if(footer&&summary.length){
      if(y+14>height-14){doc.addPage();y=14;}
      y+=8;
      doc.setTextColor("#003032").setFont("helvetica","bold").text("Report totals",margin,y);
      for(const [label,value] of summary){
        y+=5;
        if(y>height-14){doc.addPage();y=16;}
        doc.setTextColor("#003032").setFont("helvetica","normal").text(label,margin,y);
        doc.text(new Intl.NumberFormat("en",{maximumFractionDigits:4}).format(value),margin+90,y,{align:"right"});
      }
    }
    for(let page=1;page<=doc.getNumberOfPages();page++){
      doc.setPage(page);doc.setFontSize(8).setTextColor("#536572").text(`PharmaDev  •  ${page} / ${doc.getNumberOfPages()}`,margin,height-7);
    }
    bytes=new Uint8Array(doc.output("arraybuffer"));
  }
  return new Response(Uint8Array.from(bytes).buffer,{headers:{
    "Content-Type":format==="pdf"?"application/pdf":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition":`attachment; filename="${filename}.${extension}"`,"Cache-Control":"private, no-store",
  }});
}
