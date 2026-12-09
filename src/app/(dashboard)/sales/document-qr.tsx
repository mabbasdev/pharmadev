import "server-only";
import QRCode from "qrcode";

import { salesInvoiceQrOptions } from "@/lib/inventory/sales-invoice-display";

export async function DocumentQr({url,invoice=false}:{url:string;invoice?:boolean}){
  if(invoice){
    const image=await QRCode.toDataURL(url,salesInvoiceQrOptions);
    return <a href={url} referrerPolicy="no-referrer" aria-label="Open invoice from QR code" className="block w-fit">
      {/* eslint-disable-next-line @next/next/no-img-element -- locally encoded QR code */}
      <img src={image} width={76} height={76} alt="Invoice QR code" className="block size-[20mm]"/>
    </a>;
  }
  const image=await QRCode.toDataURL(url,{margin:4,width:240,errorCorrectionLevel:"M"});
  return <div className="my-4 flex flex-wrap items-center gap-3">
    {/* eslint-disable-next-line @next/next/no-img-element -- locally encoded QR code */}
    <img src={image} width={104} height={104} alt="QR code for the read-only document"/>
    <a className="text-sm font-semibold underline" href={url} referrerPolicy="no-referrer">Open read-only document</a>
  </div>;
}
