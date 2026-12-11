import { reviewDownload } from "../../../reports/review-download";
import { workspaceConfigured } from "@/lib/db/development";
import { readFeatureSettings } from "@/lib/features/settings";
import { routeFeatureState } from "@/lib/features/definitions";
import { readInventoryDocuments } from "@/lib/inventory/ledger";

function csv(value:string|null) {
  const text=value??"";
  return '"' + (/^[\s]*[=+@-]/.test(text)?"'":"") + text.replaceAll('"','""') + '"';
}

export async function GET(request:Request) {
  if(!workspaceConfigured()||routeFeatureState("/sales/invoices",(await readFeatureSettings()).policies)!=="available")
    return new Response("Not found",{status:404});
  if(new URL(request.url).searchParams.has("format"))return reviewDownload(request,"sales", "/sales/invoices");
  const encoder=new TextEncoder();
  let offset=0;
  const stream=new ReadableStream<Uint8Array>({
    start(controller){controller.enqueue(encoder.encode("Invoice,Date,Customer,Seller,Warehouse,Units,Currency,Subtotal,Tax,Total,Paid,Balance,Status\r\n"));},
    async pull(controller) {
      const rows=await readInventoryDocuments("sale",undefined,offset);
      for(const sale of rows.slice(0,50))controller.enqueue(encoder.encode([
        sale.reference,sale.posted_at,sale.customer,sale.seller_name??null,sale.warehouse,sale.units,sale.currency,sale.net,sale.tax,
        sale.total,sale.paid,sale.balance,sale.payment_status,
      ].map(csv).join(",")+"\r\n"));
      offset+=50;
      if(rows.length<=50)controller.close();
    },
  });
  return new Response(stream,{headers:{"Cache-Control":"private, no-store","Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="PharmaDev-invoices.csv"'}});
}
