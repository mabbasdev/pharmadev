"use client";

import { useCurrencyFormatter, useFeatureAccess } from "@/components/providers/ProjectSettings";
import Link from "@/components/ui/feature-link";
import StatCard from "@/components/dashboard/StatCard";
import type { TimeRange } from "@/lib/business-period";
import type { ChartPoint } from "@/lib/reporting/data";
import SalesChart from "@/components/charts/SalesChart";
import InventoryChart from "@/components/charts/InventoryChart";
import { ActionLink,LedgerTable } from "../inventory/_ledger/ui";
import type { Batch,InventoryDocument } from "@/lib/inventory/ledger-types";
import { formatCurrency as formatSaleAmount } from "@/lib/utils";
import QuickActions from "@/components/dashboard/QuickActions";
import {
  DollarSign,
  Clock,
  ShoppingCart,
  Package,
  AlertTriangle,
  Ban,
  TrendingUp,
} from "lucide-react";

const statCards = [
  {title:"Expiry Alerts",detail:"Expired or within the configured alert window",path:"/inventory/expiry",href:"/inventory/expiry",
    icon:AlertTriangle,iconBg:"bg-warning/10",iconColor:"text-warning"},
  {
    title: "Today's Sales",
    path: "/sales/all",
    icon: ShoppingCart,
    iconBg: "bg-accent/15",
    iconColor: "text-accent-foreground",
  },
  {
    title: "Revenue This Month",
    path: "/reports/sales",
    icon: DollarSign,
    iconBg: "bg-success/10",
    iconColor: "text-success",
  },
  {
    title: "Net Purchases",
    detail: "Posted receipts less supplier credits",
    path: "/purchases/all",
    icon: TrendingUp,
    iconBg: "bg-info/10",
    iconColor: "text-info",
  },
  {
    title: "Net Supplier Payments",
    path: "/purchases/all",
    detail: "Payments sent less refunds received",
    icon: DollarSign,
    iconBg: "bg-info/10",
    iconColor: "text-info",
  },
  {
    title: "Customer Receivables",
    path: "/customers/transactions",
    href: "/customers/transactions/receivables",
    detail: "Outstanding customer balances after payments and credits",
    icon: Clock,
    iconBg: "bg-warning/10",
    iconColor: "text-warning",
  },
  {
    title: "Supplier Refunds Due",
    path: "/purchases/returns",
    href: "/purchases/returns?status=Outstanding%20refunds",
    detail: "Uncollected supplier refunds",
    icon: Clock, iconBg: "bg-warning/10", iconColor: "text-warning",
  },
  {
    title: "Pending Purchase Payments",
    path: "/purchases/all",
    href: "/purchases/all?status=pending",
    detail: "View unpaid and partially paid receipts",
    icon: Clock,
    iconBg: "bg-warning/10",
    iconColor: "text-warning",
  },
  {
    title: "Total Medicines",
    path: "/inventory/medicines",
    icon: Package,
    iconBg: "bg-primary/10",
    iconColor: "text-primary",
  },
  {
    title: "Low Stock",
    path: "/inventory/stock",
    icon: AlertTriangle,
    iconBg: "bg-warning/10",
    iconColor: "text-warning",
  },
  {
    title: "Out of Stock",
    path: "/inventory/stock",
    icon: Ban,
    iconBg: "bg-destructive/10",
    iconColor: "text-destructive",
  },
  {
    title: "Gross Profit",
    path: "/reports/profit-loss",
    icon: TrendingUp,
    iconBg: "bg-success/10",
    iconColor: "text-success",
  },
];

function RestrictedCard({ title }: { title: string }) {
  return <div className="rounded-xl border border-border bg-card p-5">
    <h3 className="font-semibold">{title}</h3>
    <p className="mt-1 text-sm text-muted-foreground">Contact your administrator for access.</p>
  </div>;
}

export default function DashboardClient({ catalogCounts, categoryData, ledger, sales, expiry, range, trend, operatorName }: {
  catalogCounts: Partial<Record<string, number>>;
  categoryData: { category: string; value: number }[];
  ledger: { totals: {revenue:string;profit:string|null;today:string;purchases:string;supplier_payments:string;supplier_refunds_due:string;pending_purchase_payments:string;customer_receivables:string}} | null;
  range:TimeRange;
  operatorName:string;
  trend:ChartPoint[]|null;
  sales: InventoryDocument[];
  expiry: Batch[];
}) {
  const formatCurrency = useCurrencyFormatter();
  const access = useFeatureAccess();
  const financial: Record<string,string | undefined> = {
    "Today's Sales":ledger?.totals.today,"Revenue This Month":ledger?.totals.revenue,
    "Net Purchases":ledger?.totals.purchases,"Net Supplier Payments":ledger?.totals.supplier_payments,
    "Customer Receivables":ledger?.totals.customer_receivables,
    "Supplier Refunds Due":ledger?.totals.supplier_refunds_due,
    "Pending Purchase Payments":ledger?.totals.pending_purchase_payments,"Gross Profit":ledger?.totals.profit??undefined,
  };
  return (
    <div className="min-w-0 space-y-6">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl font-bold text-foreground">Dashboard</h1>
        <p className="mt-1 text-muted-foreground [overflow-wrap:anywhere]">
          {operatorName?`Welcome back, ${operatorName}.`:"Welcome back."}
        </p>
      </div>

      {/* Quick Actions */}
      <QuickActions />

      {/* Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 auto-rows-fr gap-4">
        {statCards.filter(({path})=>access(path)!=="hidden").map(card=>{
          if(access(card.path)==="disabled")return <RestrictedCard key={card.title} title={card.title}/>;
          return <StatCard key={card.title} title={card.title} detail={card.detail}
            footer={<Link className="text-sm font-medium text-primary hover:underline" href={card.href??card.path}>
              <span className="sr-only">{card.title} · </span>{card.href?.includes("status=pending")?"View pending purchases":"View details"}
            </Link>}
            value={financial[card.title]!==undefined?formatCurrency(financial[card.title]!):catalogCounts[card.title]?.toLocaleString("en")??"—"}
            icon={card.icon} iconBg={card.iconBg} iconColor={card.iconColor}/>;

        })}
      </div>

        {access("/sales/all") !== "hidden" && (
          access("/sales/all") === "disabled" ? <RestrictedCard title="Sales overview" /> :
            <SalesChart data={trend} range={range} showPurchases={access("/purchases/all") === "available"} />
        )}
      <div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-2">
        {access("/inventory/medicines") !== "hidden" && (
          access("/inventory/medicines") === "disabled" ? <RestrictedCard title="Inventory overview" /> :
            <InventoryChart data={categoryData} />
        )}
        {access("/sales/all") === "available" && <section className="min-w-0 space-y-2"><h2 className="font-semibold">Recent posted sales</h2>
          <LedgerTable mobileCards title="Recent posted sales" columns={["Warehouse","Seller","Sale before returns","Invoice"]}
            rows={sales.map(s=>[s.warehouse,s.seller_name||"—",formatSaleAmount(s.net??"0",s.currency),<ActionLink key={s.id} href={`/sales/all/${s.id}`}>View invoice</ActionLink>])}/></section>}
        {access("/inventory/expiry") !== "hidden" && (
          access("/inventory/expiry") === "disabled" ? <RestrictedCard title="Expiry alerts" /> :
            <section className="min-w-0 space-y-2"><h2 className="font-semibold">Nearest batch expiries</h2>
              <LedgerTable mobileCards title="Nearest batch expiries" columns={["Medicine","Lot","Expiry","On hand"]}
                rows={expiry.map(b=>[b.medicine,b.lot_number,b.expires_on,b.physical])}/></section>
        )}
      </div>
    </div>
  );
}
