import Image from "next/image";
import type { InvoiceData } from "@/lib/inventory/invoices";
import { PricingBadge } from "@/components/ui/pricing-badge";
import { pharmaDevUrl,salesInvoiceDisplay,warrantyInvoiceLabel } from "@/lib/inventory/sales-invoice-display";
import { DocumentQr } from "./document-qr";
import styles from "./sales-invoice.module.css";

function Facts({rows}:{rows:string[][]}){
  return <dl className={styles.values}>{rows.map(([key,value])=><div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>;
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
        <div><h2>{view.title}</h2><Facts rows={view.invoice}/></div>
      </header>
      <div className={styles.panels}>
        <section><h3>{view.counterpartyTitle}</h3><Facts rows={view.customer}/></section>
        <section><h3>{view.contextTitle}</h3><Facts rows={view.delivery}/></section>
      </div>
      {view.lines.length>0&&<div className={styles.tableScroll}>
        <table className={styles.items}>
          <thead><tr>{view.headlines.map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{view.lines.map((row,index)=><tr key={index}>{row.map((cell,i)=><td key={i}>{i===2?<><strong>{cell.split("\n")[0]}</strong><small className="block">{cell.split("\n")[1]}</small></>:cell.includes("\n")?<>{cell.split("\n")[0]}<small className="block">{cell.split("\n")[1]}</small></>:cell}</td>)}</tr>)}</tbody>
        </table>
      </div>}
      {data.salesInvoice&&<div className="my-2 print:hidden"><PricingBadge tier={data.pricingTier??"regular"}/></div>}
      <div className={styles.summary}>
        <div><strong className={styles.status}>{data.status}</strong>{view.statusDetail&&<p>{view.statusDetail}</p>}{data.documentNote&&<p>{data.documentNote}</p>}</div>
        <Facts rows={view.moneyRows}/>
      </div>
      <footer className={styles.footer}>
        {data.shareUrl&&<div className={styles.footerQr}><DocumentQr url={data.shareUrl} invoice/></div>}
        <div className={styles.footerText}>
          {view.terms.length>0&&<p>{view.reverseNote}</p>}
          {data.settings.footer&&<p>{data.settings.footer}</p>}
          <a href={pharmaDevUrl}>Issued by PharmaDev</a>
        </div>
      </footer>
      {data.salesInvoice&&data.pricingTier==="warranty"&&<div className="mt-3 rounded-lg border border-emerald-600/25 bg-emerald-500/10 p-3 text-center text-sm font-semibold text-emerald-800 print:hidden">{warrantyInvoiceLabel}</div>}
    </section>
    {view.terms.length>0&&<section className={styles.back} aria-label="Reverse side">
      <header><h2>{view.title} · Reverse side</h2><p>{data.reference}</p></header>
      {view.terms.map(([title,text])=><section key={title}><h3>{title}</h3><p>{text}</p></section>)}
    </section>}
  </div>;
}
