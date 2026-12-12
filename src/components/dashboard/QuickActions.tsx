"use client";

import { useFeatureAccess } from "@/components/providers/ProjectSettings";
import Link from "@/components/ui/feature-link";
import {
  ShoppingCart,
  Pill,
  ClipboardList,
  Users,
  Truck,
  AlertTriangle,
} from "lucide-react";

const actions = [
  {
    label: "New Sale",
    href: "/sales/pos",
    icon: ShoppingCart,
    color: "bg-accent text-accent-foreground",
  },
  {
    label: "Add Medicine",
    href: "/inventory/medicines",
    icon: Pill,
    color: "bg-accent text-accent-foreground",
  },
  {
    label: "Create PO",
    href: "/purchases/orders",
    icon: ClipboardList,
    color: "bg-info text-white",
  },
  {
    label: "Add Customer",
    href: "/customers/all",
    icon: Users,
    color: "bg-success text-white",
  },
  {
    label: "Add Supplier",
    href: "/purchases/suppliers",
    icon: Truck,
    color: "bg-warning text-white",
  },
  {
    label: "Expiry Alerts",
    href: "/inventory/expiry",
    icon: AlertTriangle,
    color: "bg-destructive text-white",
  },
];

export default function QuickActions() {
  const access = useFeatureAccess();
  const visibleActions = actions.filter(({ href }) => access(href) !== "hidden");
  if (!visibleActions.length) return null;
  return (
    <div className="bg-card rounded-xl border border-border p-5">
      <h3 className="font-semibold text-foreground mb-4">Quick Actions</h3>
      <div className="grid grid-cols-2 gap-2 min-[360px]:grid-cols-3 lg:grid-cols-6">
        {visibleActions.map((action) => (
          <Link
            key={action.label}
            href={action.href}
            className="flex min-w-0 flex-col items-center gap-2 p-2 sm:p-3 rounded-xl hover:bg-muted transition-colors group"
          >
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center ${action.color} group-hover:scale-105 transition-transform`}
            >
              <action.icon className="h-5 w-5" />
            </div>
            <span className="text-xs font-medium text-foreground text-center leading-tight">
              {action.label}
              {access(action.href) === "disabled" && <span className="mt-0.5 block text-[11px] text-muted-foreground">Contact admin</span>}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
