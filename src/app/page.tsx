import Link from "next/link";
import { ArrowDown, ArrowUpRight, Boxes, ChartNoAxesCombined, Mail, Phone, Pill, ReceiptText, Warehouse } from "lucide-react";
import { z } from "zod";

const features = [
  { title: "Inventory", description: "Track stock, lots and expiry across warehouses.", Icon: Boxes },
  { title: "Sales and purchases", description: "Manage invoices, payments, warranty pricing and returns.", Icon: ReceiptText },
  { title: "Reporting", description: "Reconcile sales, tax, stock costs and outstanding balances.", Icon: ChartNoAxesCombined },
];

const stock = [
  { item: "Oral rehydration salts", lot: "LOT-014", status: "Available" },
  { item: "Vitamin C tablets", lot: "LOT-036", status: "Low stock" },
  { item: "Saline solution", lot: "LOT-082", status: "Expiring soon" },
];

const focus = "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#467143]";

function InventoryPreview() {
  return <figure className="relative min-w-0 overflow-hidden rounded-[1.75rem] bg-[#17352c] p-4 text-[#e9f4df] sm:p-7 lg:p-8">
    <figcaption className="mb-4 flex items-center gap-2 text-xs font-semibold text-[#cee1c4]">
      <Warehouse aria-hidden className="size-4"/> Example warehouse view
    </figcaption>
    <div className="overflow-hidden rounded-xl border border-[#4d6958] bg-[#203d33] shadow-xl shadow-black/20">
      <div className="flex items-center gap-3 border-b border-[#4d6958] p-4 sm:px-5">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#d8f478] text-[#1c3227]"><Boxes aria-hidden className="size-5"/></span>
        <div><p className="text-sm font-bold">Stock by lot</p><p className="text-xs text-[#cee1c4]">Main warehouse</p></div>
      </div>
      <table className="text-left text-xs sm:text-sm">
        <thead className="text-[#cee1c4]">
          <tr><th scope="col" className="px-3 py-3 font-medium sm:px-5">Medicine</th><th scope="col" className="hidden px-2 py-3 font-medium min-[460px]:table-cell">Lot</th><th scope="col" className="px-3 py-3 font-medium sm:px-5">Status</th></tr>
        </thead>
        <tbody className="divide-y divide-[#4d6958] border-t border-[#4d6958]">
          {stock.map(({ item, lot, status }) => <tr key={lot}>
            <th scope="row" className="px-3 py-3 font-medium sm:px-5">{item}</th>
            <td className="hidden px-2 py-3 text-[#cee1c4] min-[460px]:table-cell">{lot}</td>
            <td className="px-3 py-3 sm:px-5">
              <span className={`inline-block rounded-md px-2 py-1 text-xs ${status === "Available" ? "bg-[#304c35] text-[#d9f6b0]" : "bg-[#484732] text-[#ffe4a1]"}`}>{status}</span>
            </td>
          </tr>)}
        </tbody>
      </table>
    </div>
  </figure>;
}

export default function Home() {
  const email = z.email().safeParse(process.env.PHARMADEV_PUBLIC_EMAIL?.trim()).data;
  const phone = process.env.PHARMADEV_PUBLIC_PHONE?.trim() ?? "";
  const phoneNumber = phone.replace(/[() -]/g, "");
  const hasPhone = /^\+?[0-9]{7,15}$/.test(phoneNumber);
  const hasContact = Boolean(email || hasPhone);

  return <div className="min-h-dvh bg-[#f6f6ee] text-[#172c24]">
    <header className="border-b border-[#dce1d2]">
      <div className="mx-auto flex min-h-20 max-w-[82rem] items-center justify-between gap-4 px-5 sm:px-10">
        <div className="flex items-center gap-3 text-lg font-extrabold tracking-tight">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#d8f478] text-[#172c24]"><Pill aria-hidden className="size-5"/></span>
          PharmaDev
        </div>
        <Link href="/login" className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg bg-[#17352c] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#284b39] ${focus}`}>
          Log in <ArrowUpRight aria-hidden className="size-4"/>
        </Link>
      </div>
    </header>

    <main className="mx-auto max-w-[82rem] px-5 pb-10 sm:px-10 sm:pb-14">
      <section aria-labelledby="product-title" className="grid items-center gap-8 py-10 sm:gap-12 sm:py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] lg:py-20">
        <div className="min-w-0">
          <p className="mb-4 text-sm font-bold text-[#456347]">For pharmaceutical distributors</p>
          <h1 id="product-title" className="max-w-[12ch] text-balance text-[clamp(2.5rem,6.1vw,5.4rem)] leading-[1.04] font-extrabold tracking-[-0.065em]">
            Know your stock. Know what’s owed.
          </h1>
          <p className="mt-5 max-w-[44ch] text-pretty text-base leading-relaxed text-[#486051] sm:text-lg">
            PharmaDev brings warehouse inventory, purchasing, sales and customer balances together for your distribution team.
          </p>
          {hasContact && <a href="#contact" className={`mt-7 inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#749076] px-4 text-sm font-semibold transition-colors hover:bg-[#e6eddb] ${focus}`}>
            Contact us <ArrowDown aria-hidden className="size-4"/>
          </a>}
        </div>
        <InventoryPreview/>
      </section>

      <section aria-label="What PharmaDev manages">
        <ul className="grid divide-y divide-[#dce1d2] border-y border-[#dce1d2] md:grid-cols-3 md:divide-x md:divide-y-0">
          {features.map(({ title, description, Icon }) => <li key={title} className="flex items-start gap-3 py-5 md:px-5 md:first:pl-0">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#e7eedb] text-[#284b35]"><Icon aria-hidden className="size-5"/></span>
            <div><h2 className="font-bold">{title}</h2><p className="mt-1 text-sm leading-relaxed text-[#486051]">{description}</p></div>
          </li>)}
        </ul>
      </section>

      {hasContact && <section id="contact" aria-labelledby="contact-title" className="mt-8 grid scroll-mt-6 gap-4 rounded-2xl border border-[#dce1d2] bg-white/65 p-5 sm:mt-10 sm:p-7 md:grid-cols-[minmax(0,0.7fr)_minmax(0,1fr)] md:items-center">
        <div>
          <h2 id="contact-title" className="text-xl font-extrabold tracking-tight">Contact PharmaDev</h2>
          <p className="mt-1 text-sm leading-relaxed text-[#486051]">Talk to us about a demo or installation.</p>
        </div>
        <address className="grid min-w-0 gap-2 not-italic sm:grid-cols-2">
          {email && <a href={`mailto:${encodeURIComponent(email).replace("%40", "@")}`} className={`flex min-h-12 min-w-0 items-center gap-3 rounded-lg border border-[#d5ddd0] bg-[#f6f6ee] px-3 py-2.5 text-sm font-semibold hover:bg-[#e6eddb] ${focus}`}>
            <Mail aria-hidden className="size-4 shrink-0"/><span className="[overflow-wrap:anywhere]">{email}</span>
          </a>}
          {hasPhone && <a href={`tel:${phoneNumber}`} className={`flex min-h-12 min-w-0 items-center gap-3 rounded-lg border border-[#d5ddd0] bg-[#f6f6ee] px-3 py-2.5 text-sm font-semibold hover:bg-[#e6eddb] ${focus}`}>
            <Phone aria-hidden className="size-4 shrink-0"/><span className="[overflow-wrap:anywhere]">{phone}</span>
          </a>}
        </address>
      </section>}
    </main>
  </div>;
}
