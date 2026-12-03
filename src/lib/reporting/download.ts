import "server-only";
import { jsPDF } from "jspdf";
import ExcelJS from "exceljs";
import type { ReportTable } from "./format";

export async function reportDownload(format:"pdf"|"xlsx",filename:string,title:string,subtitle:string,table:ReportTable,summary:[string,number][]=[]){
  const extension=format==="pdf"?"pdf":"xlsx";
  let bytes:Uint8Array;
  if(format==="xlsx"){
    const workbook=new ExcelJS.Workbook();
    workbook.creator="PharmaDev";
    const sheet=workbook.addWorksheet("Report");
    sheet.addRow([title]);sheet.addRow([subtitle]);
    for(const [label,value] of summary)sheet.addRow([label,value]);
    sheet.addRow([]);
    const header=sheet.addRow(table.columns);
    header.font={bold:true,color:{argb:"FFFFFFFF"}};
    header.fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF003032"}};
    sheet.columns.forEach((column,index)=>{column.width=Math.max(15,Math.min(35,(table.columns[index]?.length??12)+10));});
    for(const values of table.rows){
      const row=sheet.addRow(values);
      if(row.number%2===0)row.fill={type:"pattern",pattern:"solid",fgColor:{argb:"FFF0F5F5"}};
      row.eachCell(cell=>{if(typeof cell.value==="number")cell.numFmt="#,##0.00##";});
    }
    sheet.views=[{state:"frozen",ySplit:header.number}];
    sheet.autoFilter={from:{row:header.number,column:1},to:{row:header.number,column:table.columns.length}};
    bytes=new Uint8Array(await workbook.xlsx.writeBuffer());
  }else{
    const doc=new jsPDF({orientation:"landscape",unit:"mm",format:"a4"});
    const margin=12,width=297-2*margin,height=210;
    const colWidth=width/table.columns.length;
    let y=0;
    function heading(initial:boolean){
      doc.setFillColor("#003032").roundedRect(margin,10,width,20,2,2,"F");
      doc.setTextColor("#ffffff").setFont("helvetica","bold").setFontSize(16).text(title,margin+4,18);
      doc.setFontSize(9).text(subtitle,margin+4,25);
      doc.setTextColor("#003032");y=38;
      if(initial&&summary.length){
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
      doc.setFillColor("#003032").rect(margin,y,width,7,"F");
      doc.setTextColor("#ffffff").setFontSize(8);
      table.columns.forEach((label,i)=>doc.text(label,margin+i*colWidth+2,y+4.8));
      y+=7; doc.setTextColor("#003032").setFont("helvetica","normal").setFontSize(8);
    }
    heading(true);
    for(const [index,row] of table.rows.entries()){
      const cells=row.map(cell=>doc.splitTextToSize(String(cell??"—"),colWidth-4) as string[]);
      const rowHeight=4+Math.max(...cells.map(cell=>cell.length))*3.4;
      if(y+rowHeight>height-14){doc.addPage();heading(false);}
      if(index%2===0)doc.setFillColor("#eff4f4").rect(margin,y,width,rowHeight,"F");
      cells.forEach((lines,i)=>doc.text(lines,margin+i*colWidth+2,y+4,{lineHeightFactor:1.2}));
      y+=rowHeight;
    }
    if(!table.rows.length)doc.text("No activity in this period.",margin+2,y+8);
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
