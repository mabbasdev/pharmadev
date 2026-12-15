import Link from "next/link";
import { ArrowUpRight, Boxes, ChartNoAxesCombined, Pill, ReceiptText } from "lucide-react";
import { ContactForm } from "./contact-form";

const features = [
  { title: "Inventory", description: "Track stock by warehouse, lot and expiry.", Icon: Boxes },
  { title: "Sales and purchases", description: "Manage pricing, invoices, payments and returns.", Icon: ReceiptText },
  { title: "Reporting", description: "See what sold, what came back and what is still owed.", Icon: ChartNoAxesCombined },
];

export default function Home() {
  return <div className="min-h-dvh bg-[#101716] text-[#f3f7e9]">
    <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-6 sm:px-10">
      <div className="flex items-center gap-3 text-lg font-bold tracking-tight">
        <span className="grid size-10 place-items-center rounded-xl bg-[#d8f478] text-[#152017]"><Pill aria-hidden className="size-5"/></span>
        PharmaDev
      </div>
      <Link href="/login" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#b4c796]/45 px-4 text-sm font-semibold hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d8f478]">
        Log in <ArrowUpRight aria-hidden className="size-4"/>
      </Link>
    </header>
    <main className="mx-auto grid max-w-6xl items-start gap-10 px-5 pb-12 pt-8 sm:px-10 sm:pt-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.83fr)] lg:gap-16 lg:pt-20">
      <section aria-labelledby="product-title" className="min-w-0">
        <p className="mb-4 text-sm font-semibold text-[#c6de92]">For pharmaceutical distributors</p>
        <h1 id="product-title" className="max-w-xl text-balance text-4xl font-bold leading-[1.08] tracking-[-0.04em] sm:text-6xl">
          Run your distribution business in one workspace.
        </h1>
        <p className="mt-5 max-w-lg text-pretty text-base leading-relaxed text-[#bac8bd] sm:text-lg">
          PharmaDev connects warehouse stock with purchasing, sales and customer balances so your team can follow every transaction.
        </p>
        <ul className="mt-8 divide-y divide-[#34463c] border-y border-[#34463c]">
          {features.map(({ title, description, Icon })=><li key={title} className="flex items-start gap-3 py-4">
            <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-[#d8f478]"/>
            <div><p className="font-semibold">{title}</p><p className="mt-0.5 text-sm leading-relaxed text-[#bac8bd]">{description}</p></div>
          </li>)}
        </ul>
      </section>
      <section aria-labelledby="contact-title" className="min-w-0 rounded-3xl border border-[#3b5045] bg-[#192721] p-5 shadow-xl shadow-black/20 sm:p-8">
        <h2 id="contact-title" className="text-2xl font-bold tracking-tight">Request a demo or installation</h2>
        <ContactForm/>
      </section>
    </main>
  </div>;
}
