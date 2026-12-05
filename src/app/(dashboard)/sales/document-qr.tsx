import "server-only";
import QRCode from "qrcode";

export async function DocumentQr({url}:{url:string}){
  const image=await QRCode.toDataURL(url,{margin:4,width:240,errorCorrectionLevel:"M"});
  return <div className="my-4 flex flex-wrap items-center gap-3">
    {/* eslint-disable-next-line @next/next/no-img-element -- locally encoded QR code */}
    <img src={image} width={104} height={104} alt="QR code for the read-only document"/>
    <a className="text-sm font-semibold underline" href={url} referrerPolicy="no-referrer">Open read-only document</a>
  </div>;
}
