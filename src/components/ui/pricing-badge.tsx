import { pricingTierLabel, type PricingTier } from "@/lib/inventory/pricing-tier";

export function PricingBadge({ tier, customer = false }: { tier: PricingTier; customer?: boolean }) {
  const warranty = tier === "warranty";
  return <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${warranty
    ? "border-emerald-600/25 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
    : "border-slate-500/25 bg-slate-500/10 text-slate-700 dark:text-slate-300"}`}>
    {customer ? (warranty ? "Licensed · Warranty" : "Regular · Unlicensed") : pricingTierLabel[tier]}
  </span>;
}
