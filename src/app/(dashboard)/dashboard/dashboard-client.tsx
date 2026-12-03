"use client";

import { useCurrencyFormatter, useFeatureAccess } from "@/components/providers/ProjectSettings";
import StatCard from "@/components/dashboard/StatCard";
import type { TimeRange } from "@/lib/business-period";
import type { ChartPoint } from "@/lib/reporting/data";
import SalesChart from "@/components/charts/SalesChart";
import InventoryChart from "@/components/charts/InventoryChart";
import { ActionLink,LedgerTable } from "../inventory/_ledger/ui";
import type { Batch,InventoryDocument } from "@/lib/inventory/ledger-types";
import QuickActions from "@/components/dashboard/QuickActions";
import {
  DollarSign,
  ShoppingCart,
  Package,
  AlertTriangle,
  Ban,
  TrendingUp,
} from "lucide-react";

const statCards = [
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
    title: "Total Purchases",
    path: "/purchases/all",
    icon: TrendingUp,
    iconBg: "bg-info/10",
    iconColor: "text-info",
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

export default function DashboardClient({ catalogCounts, categoryData, ledger, sales, expiry, range, trend }: {
  catalogCounts: Partial<Record<string, number>>;
  categoryData: { category: string; value: number }[];
  ledger: { totals: {revenue:string;profit:string|null;today:string;purchases:string}} | null;
  range:TimeRange;
  trend:ChartPoint[]|null;
  sales: InventoryDocument[];
  expiry: Batch[];
}) {
  const formatCurrency = useCurrencyFormatter();
  const access = useFeatureAccess();
  const financial: Record<string,string | undefined> = {
    "Today's Sales":ledger?.totals.today,"Revenue This Month":ledger?.totals.revenue,
    "Total Purchases":ledger?.totals.purchases,"Gross Profit":ledger?.totals.profit??undefined,
  };
  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl font-bold text-foreground">Dashboard</h1>
        <p className="text-muted-foreground mt-1">
          Welcome back, Sarah. Here&apos;s your pharmacy overview.
        </p>
      </div>

      {/* Quick Actions */}
      <QuickActions />

      {/* Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.filter(({ path }) => access(path) !== "hidden").map((card) => access(card.path) === "disabled" ? (
          <RestrictedCard key={card.title} title={card.title} />
        ) : (
          <StatCard
            key={card.title}
            title={card.title}
            value={financial[card.title] !== undefined ? formatCurrency(Number(financial[card.title])) : catalogCounts[card.title]?.toLocaleString("en") ?? "—"}
            icon={card.icon}
            iconBg={card.iconBg}
            iconColor={card.iconColor}
          />
        ))}
      </div>

        {access("/sales/all") !== "hidden" && (
          access("/sales/all") === "disabled" ? <RestrictedCard title="Sales overview" /> :
            <SalesChart data={trend} range={range} showPurchases={access("/purchases/all") === "available"} />
        )}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {access("/inventory/medicines") !== "hidden" && (
          access("/inventory/medicines") === "disabled" ? <RestrictedCard title="Inventory overview" /> :
            <InventoryChart data={categoryData} />
        )}
        {access("/sales/all") === "available" && <section className="space-y-2"><h2 className="font-semibold">Recent posted sales</h2>
          <LedgerTable title="Recent posted sales" columns={["Warehouse","Net revenue","Invoice"]}
            rows={sales.map(s=>[s.warehouse,formatCurrency(Number(s.net)),<ActionLink key={s.id} href={`/sales/all/${s.id}`}>View invoice</ActionLink>])}/></section>}
        {access("/inventory/expiry") !== "hidden" && (
          access("/inventory/expiry") === "disabled" ? <RestrictedCard title="Expiry alerts" /> :
            <section className="space-y-2"><h2 className="font-semibold">Nearest batch expiries</h2>
              <LedgerTable title="Nearest batch expiries" columns={["Medicine","Lot","Expiry","On hand"]}
                rows={expiry.map(b=>[b.medicine,b.lot_number,b.expires_on,b.physical])}/></section>
        )}
      </div>
    </div>
  );
}
