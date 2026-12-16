import Image from "next/image";
import type { InvoiceData } from "@/lib/inventory/invoices";
import { PricingBadge } from "@/components/ui/pricing-badge";
import { pharmaDevUrl,salesInvoiceDisplay,warrantyInvoiceLabel } from "@/lib/inventory/sales-invoice-display";
import { DocumentQr } from "./document-qr";
import styles from "./sales-invoice.module.css";

function Facts({rows,showOriginal=false}:{rows:string[][];showOriginal?:boolean}){
  return <dl className={styles.values}>{rows.map(([key,value])=><div key={key}><dt>{key}</dt><dd>{showOriginal&&key.startsWith("Original")?`${key}: ${value}`:value}</dd></div>)}</dl>;
}

export function SalesInvoice({data}:{data:InvoiceData}){
  const view=salesInvoiceDisplay(data);
  return <div className={styles.invoice}>
    <section className={styles.front}>
      <header className={styles.heading}>
        <div className={styles.business}>
          {data.settings.logo&&<Image src={data.settings.logo} alt="" width={164} height={66} unoptimized className={styles.logo}/>}
          <h1>{data.settings.merchant}</h1>
          {data.settings.address&&<p>{data.settings.address}</p>}
          {[data.settings.phone,data.settings.email,data.settings.website].filter(Boolean).length>0&&
            <p>{[data.settings.phone,data.settings.email,data.settings.website].filter(Boolean).join(" · ")}</p>}
        </div>
        <div className={styles.documentHeading}><h2>{view.title}</h2><Facts rows={view.invoice} showOriginal/></div>
      </header>
      <div className={styles.panels}>
        <section><h3>{view.counterpartyTitle}</h3><Facts rows={view.customer}/></section>
        <section><h3>{view.contextTitle}</h3><Facts rows={view.delivery}/></section>
      </div>
      <div className={styles.itemsHeading}>
        <h3>Items</h3>
        {!data.purchaseDocument&&<><PricingBadge tier={data.pricingTier??"regular"}/><span>Amounts in {data.currency}</span></>}
      </div>
      {view.lines.length>0&&<div className={styles.tableScroll}>
        <table className={styles.items} data-purchase={Boolean(data.purchaseDocument)}>
          <thead><tr>{view.headlines.map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{view.lines.map((row,index)=><tr key={index}>{row.map((cell,i)=><td key={i}>{i===2?<><strong>{cell.split("\n")[0]}</strong><small className="block">{cell.split("\n")[1]}</small></>:cell.includes("\n")?<>{cell.split("\n")[0]}<small className="block">{cell.split("\n")[1]}</small></>:cell}</td>)}</tr>)}</tbody>
        </table>
      </div>}
      <div className={styles.summary}>
        <div className={styles.summaryNotes}>
          {view.statusDetail&&<p>{view.statusDetail}</p>}{data.documentNote&&<p>{data.documentNote}</p>}
          {data.shareUrl&&<DocumentQr url={data.shareUrl} invoice/>}
        </div>
        <section className={styles.payment}>
          <h3>Payment summary</h3>
          <p className={styles.status}>{[data.status,data.saleState].filter(Boolean).join(" / ")}</p>
          <Facts rows={view.moneyRows}/>
        </section>
      </div>
      {data.salesInvoice&&data.pricingTier==="warranty"&&<div className="mt-3 rounded-lg border border-emerald-600/25 bg-emerald-500/10 p-3 text-center text-sm font-semibold text-emerald-800 ">{warrantyInvoiceLabel}</div>}
      <footer className={styles.footer}>
        {view.terms.length>0&&<p>{view.reverseNote}</p>}
        {data.settings.footer&&<p>{data.settings.footer}</p>}
        <a href={pharmaDevUrl}>Issued by PharmaDev</a>
      </footer>

    </section>
    {view.terms.length>0&&<section className={styles.back} aria-label="Reverse side">
      <header><h2>{view.title} · Reverse side</h2><p>{data.reference}</p></header>
      {view.terms.map(([title,text])=><section key={title}><h3>{title}</h3><p>{text}</p></section>)}
    </section>}
  </div>;
}
