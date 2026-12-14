import { FileCheck2, Pill } from "lucide-react";
import { formatCurrency, formatDate } from "@/lib/utils";
import { invoiceItemName, type InvoiceData } from "@/lib/inventory/invoices";
import { DocumentQr } from "./document-qr";
import { SalesInvoice } from "./sales-invoice";
import styles from "./receipt.module.css";

export function InvoiceContent({data,showShare=true,legacy=false}: {data:InvoiceData;showShare?:boolean;legacy?:boolean}) {
  if(data.salesInvoice&&!legacy||data.purchaseDocument)return <SalesInvoice data={data.purchaseDocument&&!showShare?{...data,shareUrl:undefined}:data}/>;
  const {settings}=data;
  const money=(amount:string)=>formatCurrency(amount,data.currency);
  const contacts=[settings.phone,settings.email,settings.website].filter(Boolean);
  return <>
    <header className={styles.heading}>
      <div>
        <span className={styles.logo}><Pill size={19}/></span>
        <h1>{settings.merchant}</h1>
        {settings.address&&<p>{settings.address}</p>}
        {contacts.length>0&&<p>{contacts.join(" · ")}</p>}
      </div>
      <div><p className={styles.eyebrow}>{data.documentLabel||"Invoice"}</p><strong>{data.reference}</strong><p>{formatDate(data.date)}</p><p>{data.status}</p>{data.originalReference&&<p>Original invoice {data.originalReference}</p>}</div>
    </header>
    <section className={styles.facts}>
      <div><strong>{data.purchaseOrder?"Supplier":"Bill to"}</strong><p>{data.customer}</p>{data.customerGroup&&<p>{data.customerGroup}</p>}{data.warehouse&&<p>{data.warehouse}</p>}</div>
      <div><strong>{data.purchaseOrder?"Order details":"Payment details"}</strong><p className="capitalize">{data.purchaseOrder?data.currency:`${data.payment||"—"} · ${data.currency}`}</p><p>{data.lines.reduce((count,line)=>count+line.quantity,0)} units</p></div>
    </section>
    <table data-paper-table className={styles.items}>
      <thead><tr><th>Medicine / item</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead>
      <tbody>{data.lines.map((line,index)=><tr key={index}>
        <td>{invoiceItemName(line.name,line.type)}{line.supplier&&<small>{line.supplier}</small>}{line.sku&&<small>SKU {line.sku}</small>}{line.lot&&<small>Lot {line.lot}</small>}
          {Number(line.discount)>0&&<small>Discount {money(line.discount!)}</small>}
          {line.tax!==undefined&&<small>Tax {money(line.tax)} ({Number(line.taxRate??0)}%)</small>}</td>
        <td>{line.quantity}</td><td>{money(line.unitPrice)}</td><td>{money(line.amount)}</td>
      </tr>)}</tbody>
    </table>
    <dl className={styles.totals}>
      <div><dt>Subtotal</dt><dd>{money(data.subtotal)}</dd></div>
      {!data.purchaseOrder&&Number(data.discount)>0&&<div><dt>Discount</dt><dd>−{money(data.discount)}</dd></div>}
      {!data.purchaseOrder&&<div><dt>{data.lines.some(line=>line.tax!==undefined)?"Tax by item":`Tax (${Number(data.taxRate)}%)`}</dt><dd>{money(data.tax)}</dd></div>}
      <div className={styles.grand}><dt>{data.originalReference?"Total credit":"Grand total"}</dt><dd>{money(data.total)}</dd></div>
      {!data.purchaseOrder&&!data.originalReference&&<div><dt>Paid</dt><dd>{money(data.paid)}</dd></div>}
      {(data.originalReference||Number(data.refunded)>0)&&<div><dt>{data.originalReference?"Payout":"Refunded"}</dt><dd>{money(data.refunded)}</dd></div>}
      {!data.originalReference&&Number(data.credited)>0&&<div><dt>Credited</dt><dd>{money(data.credited!)}</dd></div>}
      {data.appliedCredit&&<div><dt>Applied to balance</dt><dd>{money(data.appliedCredit)}</dd></div>}
      {Number(data.change)>0&&<div><dt>Cash change</dt><dd>{money(data.change)}</dd></div>}
      {!data.purchaseOrder&&!data.originalReference&&<div><dt>Balance due</dt><dd>{money(data.balance)}</dd></div>}
    </dl>
    {!data.purchaseOrder&&<div className={styles.confirmation}><FileCheck2 size={17}/><div><strong>Payment status</strong><p>{data.status}</p></div></div>}
    {showShare&&data.shareUrl&&!data.salesInvoice&&<DocumentQr url={data.shareUrl}/>}
    {data.documentNote&&<p className={styles.footer}>{data.documentNote}</p>}
    {settings.footer&&<footer className={styles.footer}>{settings.footer}</footer>}
    {data.salesInvoice&&data.shareUrl&&<div className="mt-2"><DocumentQr url={data.shareUrl} invoice/></div>}
  </>;
}
