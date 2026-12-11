"use client";
import { SignOutButton } from "@/components/layout/SignOutButton";

import { PanelLeftClose } from "lucide-react";
import { sellerRoute } from "@/lib/auth/seller-routes";
import { availableNavigation } from "@/lib/features/definitions";

import { useProjectSettings } from "@/components/providers/ProjectSettings";
import { useState, useEffect } from "react";
import Link from "@/components/ui/feature-link";
import Image from "next/image";
import type { HeaderOperator } from "./AppLayout";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { navigation, type NavItem as NavItemType } from "@/config/navigation";
import { ChevronDown, LogOut, Pill } from "lucide-react";

interface SidebarNavItemProps {
  item: NavItemType;
  openMenu: string | null;
  setOpenMenu: (href: string | null) => void;
}

function SidebarNavItem({ item, openMenu, setOpenMenu }: SidebarNavItemProps) {
  const pathname = usePathname();
  const isOpen = openMenu === item.href;
  const isActive =
    pathname === item.href || pathname.startsWith(item.href + "/");
  const hasChildren = item.children && item.children.length > 0;

  if (hasChildren) {
    return (
      <div>
        <button
          onClick={() => setOpenMenu(isOpen ? null : item.href)}
          className={cn(
            "flex items-center gap-3 w-full rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-200",
            isActive
              ? "bg-accent/10 text-accent"
              : "text-sidebar-foreground/70 hover:bg-white/5 hover:text-sidebar-foreground"
          )}
        >
          <item.icon className="h-5 w-5 shrink-0" />
          <span className="flex-1 text-left">{item.title}</span>
          <ChevronDown
            className={cn(
              "h-4 w-4 transition-transform duration-200",
              isOpen && "rotate-180"
            )}
          />
        </button>
        {isOpen && (
          <div className="ml-4 mt-1 space-y-0.5 border-l border-white/10 pl-3">
            {item.children!.map((child) => (
              <Link
                key={child.href}
                href={child.href}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-all duration-200",
                  (pathname === child.href || pathname.startsWith(child.href + "/"))
                    ? "bg-accent/15 text-accent font-medium"
                    : "text-sidebar-foreground/60 hover:bg-white/5 hover:text-sidebar-foreground"
                )}
              >
                <child.icon className="h-4 w-4 shrink-0" />
                <span>{child.title}</span>
              </Link>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <Link
      href={item.href}
      className={cn(
        "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-200",
        isActive
          ? "bg-accent/10 text-accent"
          : "text-sidebar-foreground/70 hover:bg-white/5 hover:text-sidebar-foreground"
      )}
    >
      <item.icon className="h-5 w-5 shrink-0" />
      <span>{item.title}</span>
    </Link>
  );
}

export default function AppSidebar({onCollapse,overlay,operator}: {onCollapse:()=>void;overlay:boolean;operator:HeaderOperator|null}) {
  const { policies } = useProjectSettings();
  const pathname = usePathname();
  const [openMenu, setOpenMenu] = useState<string | null>(null);

  // Auto-expand the parent menu of the current route
  useEffect(() => {
    const parent = navigation.find(
      (item) =>
        item.children?.some(
          (child) =>
            pathname === child.href || pathname.startsWith(child.href + "/")
        )
    );
    if (!parent) return;
    const frame = requestAnimationFrame(() => setOpenMenu(parent.href));
    return () => cancelAnimationFrame(frame);
  }, [pathname]);

  return (
    <aside id="desktop-sidebar" aria-label="Main navigation" className={`fixed left-0 ${overlay?"top-14 sm:top-16 h-[calc(100dvh-4rem)] shadow-xl":"top-0 h-dvh"} z-40 w-64 bg-sidebar flex flex-col`}>
      {/* Logo */}
      <div className="flex shrink-0 items-center border-b border-white/10 pr-3"><Link href="/dashboard" className="flex flex-1 items-center gap-3 px-4 h-16 hover:bg-white/5 transition-colors">
        <div className="flex items-center justify-center w-9 h-9 rounded-lg bg-accent shrink-0">
          <Pill className="h-5 w-5 text-sidebar" />
        </div>
        <div className="flex flex-col">
          <span className="text-white font-bold text-lg leading-tight">
            PharmaDev
          </span>
          <span className="text-sidebar-foreground/50 text-xs">
            Inventory Management
          </span>
        </div>
      </Link>
      <button type="button" aria-label={overlay?"Dismiss sidebar preview":"Collapse sidebar"} onClick={onCollapse}
        className="grid size-8 shrink-0 place-items-center rounded-lg text-sidebar-foreground hover:bg-white/10 hover:text-white"><PanelLeftClose className="size-4"/></button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 min-h-0 overflow-y-auto py-4 px-3 space-y-1 scrollbar-thin">
        {availableNavigation(navigation, policies).filter(item=>!operator?.seller||sellerRoute(item.href)).map(item=>operator?.seller?{...item,children:item.children?.filter(child=>sellerRoute(child.href))}:item).map((item) => (
          <SidebarNavItem
            key={item.href}
            item={item}
            openMenu={openMenu}
            setOpenMenu={setOpenMenu}
          />
        ))}
      </nav>

      <div className="shrink-0 border-t border-white/10 p-3">
        <div className="flex items-center gap-1.5 rounded-xl bg-white/5 p-1.5">
          <Link href={operator?.seller?"/seller-profile":"/settings/profile"} className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 hover:bg-white/10 transition-colors">
            <Image src={operator?.photo ?? "/img/avatar/default.jpg"} alt="" unoptimized width={36} height={36}
              className="size-9 shrink-0 rounded-full object-cover ring-1 ring-white/15"/>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-white">{operator?.name ?? "My profile"}</span>
              <span className="block truncate text-xs text-sidebar-foreground/65">{operator?.title || "My profile"}</span>
            </span>
          </Link>
          <SignOutButton className="grid size-11 shrink-0 place-items-center rounded-lg text-sidebar-foreground/70 hover:bg-red-500/15 hover:text-red-300 focus-visible:outline-2 focus-visible:outline-accent">
            <LogOut className="size-4" aria-hidden="true"/>
          </SignOutButton>
        </div>
      </div>
    </aside>
  );
}
