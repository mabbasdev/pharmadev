import { FileCheck2, Pill } from "lucide-react";
import { formatCurrency, formatDate } from "@/lib/utils";
import type { InvoiceData } from "@/lib/inventory/invoices";
import styles from "./receipt.module.css";

export function InvoiceContent({data}: {data:InvoiceData}) {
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
      <div><p className={styles.eyebrow}>Invoice</p><strong>{data.reference}</strong><p>{formatDate(data.date)}</p><p>{data.status}</p></div>
    </header>
    <section className={styles.facts}>
      <div><strong>Bill to</strong><p>{data.customer}</p>{data.customerGroup&&<p>{data.customerGroup}</p>}<p>{data.warehouse}</p></div>
      <div><strong>Payment details</strong><p className="capitalize">{data.payment||"—"} · {data.currency}</p><p>{data.lines.reduce((count,line)=>count+line.quantity,0)} units</p></div>
    </section>
    <table className={styles.items}>
      <thead><tr><th>Medicine / item</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead>
      <tbody>{data.lines.map((line,index)=><tr key={index}>
        <td>{line.name}{line.lot&&<small>Lot {line.lot}</small>}</td>
        <td>{line.quantity}</td><td>{money(line.unitPrice)}</td><td>{money(line.amount)}</td>
      </tr>)}</tbody>
    </table>
    <dl className={styles.totals}>
      <div><dt>Subtotal</dt><dd>{money(data.subtotal)}</dd></div>
      {Number(data.discount)>0&&<div><dt>Discount</dt><dd>−{money(data.discount)}</dd></div>}
      <div><dt>Tax ({Number(data.taxRate)}%)</dt><dd>{money(data.tax)}</dd></div>
      <div className={styles.grand}><dt>Grand total</dt><dd>{money(data.total)}</dd></div>
      <div><dt>Paid</dt><dd>{money(data.paid)}</dd></div>
      {Number(data.refunded)>0&&<div><dt>Refunded</dt><dd>{money(data.refunded)}</dd></div>}
      {Number(data.change)>0&&<div><dt>Cash change</dt><dd>{money(data.change)}</dd></div>}
      <div><dt>Balance due</dt><dd>{money(data.balance)}</dd></div>
    </dl>
    <div className={styles.confirmation}><FileCheck2 size={17}/><div><strong>Payment status</strong><p>{data.status}</p></div></div>
    {settings.footer&&<footer className={styles.footer}>{settings.footer}</footer>}
  </>;
}
