import { cn } from "@/lib/utils";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

interface StatCardProps {
  title: string;
  value: string | number;
  detail?: string;
  footer?: ReactNode;
  icon: LucideIcon;
  change?: number;
  changeLabel?: string;
  iconColor?: string;
  iconBg?: string;
}

export default function StatCard({
  title,
  value,
  detail,
  footer,
  icon: Icon,
  change,
  changeLabel = "vs last month",
  iconColor = "text-accent-foreground",
  iconBg = "bg-accent/15",
}: StatCardProps) {
  const isPositive = change && change > 0;
  const isNegative = change && change < 0;
  const isNeutral = !change || change === 0;

  return (
    <div className="flex h-full min-w-0 flex-col bg-card rounded-xl border border-border p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <p className="text-sm font-medium text-muted-foreground">{title}</p>
          <p className="text-2xl font-bold text-foreground mt-1">{value}</p>
        </div>
        <div
          className={cn(
            "flex items-center justify-center size-11 shrink-0 rounded-xl",
            iconBg
          )}
        >
          <Icon className={cn("h-5 w-5", iconColor)} />
        </div>
      </div>
      {detail&&<p className="mt-2 text-xs text-muted-foreground">{detail}</p>}
      {footer&&<div className="mt-auto pt-3">{footer}</div>}
      {change !== undefined && (
        <div className="flex items-center gap-1.5 mt-3">
          {isPositive && (
            <TrendingUp className="h-3.5 w-3.5 text-success" />
          )}
          {isNegative && (
            <TrendingDown className="h-3.5 w-3.5 text-destructive" />
          )}
          {isNeutral && <Minus className="h-3.5 w-3.5 text-muted-foreground" />}
          <span
            className={cn(
              "text-xs font-medium",
              isPositive && "text-success",
              isNegative && "text-destructive",
              isNeutral && "text-muted-foreground"
            )}
          >
            {isPositive && "+"}
            {change}%
          </span>
          <span className="text-xs text-muted-foreground">{changeLabel}</span>
        </div>
      )}
    </div>
  );
}
