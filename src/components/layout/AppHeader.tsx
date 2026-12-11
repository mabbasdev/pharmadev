"use client";
import { SignOutButton } from "@/components/layout/SignOutButton";

import { useFeatureAccess } from "@/components/providers/ProjectSettings";
import { useState } from "react";
import { usePathname } from "next/navigation";
import Link from "@/components/ui/feature-link";
import Image from "next/image";
import {
  Menu,
  PanelLeftOpen,
  Bell,
  ChevronRight,
  Moon,
  Sun,
  User,
  Settings,
  LogOut,
  CreditCard,
  HelpCircle,
  ChevronDown,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { NotificationBell } from "./WorkspaceNotifications";
import { useTheme } from "@/components/providers/ThemeProvider";

import type { HeaderOperator } from "./AppLayout";

interface AppHeaderProps {
  operator: HeaderOperator|null;
  onMobileMenuToggle: () => void;
  collapsed: boolean;
  onPreview: (open: boolean) => void;
  onExpand: () => void;
}

const breadcrumbMap: Record<string, string> = {
  dashboard: "Dashboard",
  inventory: "Inventory",
  medicines: "Medicines",
  categories: "Categories",
  brands: "Brands",
  units: "Units",
  batches: "Lot Management",
  stock: "Stock Levels",
  expiry: "Expiry Management",
  adjustments: "Stock Adjustments",
  transfers: "Stock Transfers",
  barcodes: "Barcode Management",
  sales: "Sales",
  pos: "Point of Sale",
  all: "All",
  returns: "Returns",
  invoices: "Invoices",
  quotations: "Quotations",
  delivery: "Delivery",
  riders: "Delivery Personnel",
  purchases: "Purchases",
  orders: "Purchase Orders",
  suppliers: "Suppliers",
  "goods-received": "Goods Received",
  customers: "Customers",
  groups: "Customer Groups",
  transactions: "Transactions",
  prescriptions: "Prescriptions",
  details: "Details",
  history: "History",
  finance: "Finance",
  payments: "Payments",
  expenses: "Expenses",
  income: "Income",
  "cash-register": "Cash Register",
  reports: "Reports",
  "sales-reports": "Sales Reports",
  "purchase-reports": "Purchase Reports",
  "inventory-reports": "Inventory Reports",
  "expiry-reports": "Expiry Reports",
  "profit-loss": "Profit & Loss",
  tax: "Tax Reports",
  staff: "Staff & Access",
  members: "Staff Members",
  roles: "Roles",
  permissions: "Permissions",
  notifications: "Notifications",
  settings: "Settings",
  general: "General",
  profile: "My Profile",
  business: "Business",
  payment: "Payment",
  invoice: "Invoice",
  security: "Security",
  appearance: "Appearance",
  sellers: "Sellers",
  "seller-profile": "My Profile",
  help: "Help & Support",
};

export default function AppHeader({ operator, onMobileMenuToggle, collapsed, onPreview, onExpand }: AppHeaderProps) {
  const pathname = usePathname();
  const { theme, toggleTheme } = useTheme();
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  const access = useFeatureAccess();
  const notifications = operator?.seller ? "hidden" : access("/notifications");
  const profile = operator?.seller ? "available" : access("/settings/profile");
  const userMenuVisible = operator?.seller || ["/settings/profile", "/settings/general", "/settings/payment", "/help", "/login"].some((path) => access(path) !== "hidden");

  const segments = pathname.split("/").filter(Boolean);
  const breadcrumbs = segments.map((segment, index) => ({
    label: segment === "orders" && segments[0] === "delivery" ? "Deliveries" : breadcrumbMap[segment] || segment,
    href: "/" + segments.slice(0, index + 1).join("/"),
    isLast: index === segments.length - 1,
  }));

  return (
    <header className="sticky top-0 z-30 h-14 sm:h-16 bg-card border-b border-border flex items-center px-3 sm:px-4 lg:px-6 gap-2 sm:gap-4" role="banner">
      {/* Mobile menu toggle */}
      <button
        onClick={onMobileMenuToggle}
        className="lg:hidden p-2 rounded-lg hover:bg-muted transition-colors"
        aria-label="Open navigation menu"
        type="button"
      >
        <Menu className="h-5 w-5 text-foreground" />
      </button>

      {collapsed && <button type="button" className="hidden size-9 shrink-0 place-items-center rounded-lg text-foreground hover:bg-muted lg:grid"
        aria-label="Expand sidebar" aria-controls="desktop-sidebar" onPointerEnter={()=>onPreview(true)} onPointerLeave={()=>onPreview(false)} onClick={onExpand}>
        <PanelLeftOpen className="size-5"/>
      </button>}

      {/* Breadcrumbs */}
      <nav className="hidden md:flex items-center gap-1 text-sm min-w-0" aria-label="Breadcrumb">
        <Link
          href="/dashboard"
          className="text-muted-foreground hover:text-foreground transition-colors shrink-0"
        >
          Home
        </Link>
        {breadcrumbs.map((crumb) => (
          <span key={crumb.href} className="flex items-center gap-1 min-w-0">
            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            {crumb.isLast ? (
              <span className="text-foreground font-medium truncate">{crumb.label}</span>
            ) : (
              <Link
                href={crumb.href}
                className="text-muted-foreground hover:text-foreground transition-colors truncate"
              >
                {crumb.label}
              </Link>
            )}
          </span>
        ))}
      </nav>

      <div className="flex-1" />

      {/* Theme toggle */}
      <button
        onClick={toggleTheme}
        className="p-2 rounded-lg hover:bg-muted transition-colors"
        aria-label="Toggle theme"
      >
        {theme === "dark" ? (
          <Sun className="h-5 w-5 text-foreground" />
        ) : (
          <Moon className="h-5 w-5 text-foreground" />
        )}
      </button>

      {notifications === "disabled" && (
        <Link href="/notifications" aria-label="Notifications" className="rounded-lg p-2 text-muted-foreground hover:bg-muted"><Bell className="size-5" /></Link>
      )}
      {notifications === "available" && <NotificationBell/>}

      {userMenuVisible && <div className="relative">
        <button
          onClick={() => setUserMenuOpen(!userMenuOpen)}
          className="hidden md:flex items-center gap-2 pl-3 border-l border-border hover:bg-muted/50 rounded-lg py-1.5 pr-2 transition-colors"
        >
          {profile !== "hidden" ? <div className="w-8 h-8 rounded-full overflow-hidden bg-primary flex items-center justify-center shrink-0">
            <Image src={operator?.photo??"/img/avatar/default.jpg"} alt="Profile photo" unoptimized width={32} height={32} className="w-full h-full object-cover" />
          </div> : <Settings aria-hidden className="size-5 text-muted-foreground" />}
          {profile !== "hidden" && <div className="hidden lg:block text-left">
            <p className="text-sm font-medium text-foreground leading-tight">
              {operator?.name??"My Profile"}
            </p>
            {operator?.title&&<p className="text-xs text-muted-foreground">{operator.title}</p>}
          </div>}
          <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform duration-200", userMenuOpen && "rotate-180")} />
        </button>

        {/* Mobile user icon */}
        <button
          onClick={() => setUserMenuOpen(!userMenuOpen)}
          className="md:hidden p-1 rounded-full overflow-hidden hover:bg-muted transition-colors"
          aria-label="Account and settings"
          type="button"
        >
          {profile !== "hidden" ? <div className="w-8 h-8 rounded-full overflow-hidden bg-primary flex items-center justify-center">
            <Image src={operator?.photo??"/img/avatar/default.jpg"} alt="Profile photo" unoptimized width={32} height={32} className="w-full h-full object-cover" />
          </div> : <Settings aria-hidden className="size-5 text-muted-foreground" />}
        </button>

        {userMenuOpen && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setUserMenuOpen(false)} />
            <div className="absolute right-0 top-full mt-2 w-64 bg-card rounded-xl border border-border shadow-lg z-50 overflow-hidden">
              {/* User info */}
              {profile !== "hidden" && <div className="p-4 border-b border-border bg-muted/30">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full overflow-hidden bg-primary flex items-center justify-center shrink-0">
                    <Image src={operator?.photo??"/img/avatar/default.jpg"} alt="Profile photo" unoptimized width={40} height={40} className="w-full h-full object-cover" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-foreground">{operator?.name??"My Profile"}</p>
                    <p className="text-xs text-muted-foreground">{operator?.email}</p>
                    {operator?.title&&<span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-accent/15 text-accent-foreground mt-1">{operator.title}</span>}
                  </div>
                </div>
              </div>}

              {/* Menu items */}
              <div className="py-2">
                <Link
                  href={operator?.seller?"/seller-profile":"/settings/profile"}
                  onClick={() => setUserMenuOpen(false)}
                  className="flex items-center gap-3 px-4 py-2.5 text-sm text-foreground hover:bg-muted transition-colors"
                >
                  <User className="h-4 w-4 text-muted-foreground" />
                  My Profile
                </Link>
                {!operator?.seller&&<><Link
                  href="/settings/general"
                  onClick={() => setUserMenuOpen(false)}
                  className="flex items-center gap-3 px-4 py-2.5 text-sm text-foreground hover:bg-muted transition-colors"
                >
                  <Settings className="h-4 w-4 text-muted-foreground" />
                  Settings
                </Link>
                <Link
                  href="/settings/payment"
                  onClick={() => setUserMenuOpen(false)}
                  className="flex items-center gap-3 px-4 py-2.5 text-sm text-foreground hover:bg-muted transition-colors"
                >
                  <CreditCard className="h-4 w-4 text-muted-foreground" />
                  Billing
                </Link>
                <Link
                  href="/help"
                  onClick={() => setUserMenuOpen(false)}
                  className="flex items-center gap-3 px-4 py-2.5 text-sm text-foreground hover:bg-muted transition-colors"
                >
                  <HelpCircle className="h-4 w-4 text-muted-foreground" />
                  Help & Support
                </Link></>}
              </div>

              {/* Logout */}
              <div className="border-t border-border py-2">
                <SignOutButton className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-destructive hover:bg-destructive/5">
                  <LogOut className="h-4 w-4" />Sign Out
                </SignOutButton>
              </div>
            </div>
          </>
        )}
      </div>}
    </header>
  );
}
