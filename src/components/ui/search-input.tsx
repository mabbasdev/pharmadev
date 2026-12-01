import type { ComponentPropsWithRef } from "react";
import { Search } from "lucide-react";
import { Input } from "./input";
import { cn } from "@/lib/utils";

export function SearchInput({ className, placeholder, inputClassName, ...props }: ComponentPropsWithRef<typeof Input> & { inputClassName?: string }) {
  return (
    <div className={cn("relative w-full min-w-0", className)}>
      <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input type="search" placeholder={placeholder} aria-label={placeholder}
        className={cn("h-10 rounded-xl border-border bg-background pl-9 pr-3 text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-primary/25", inputClassName)}
        {...props} />
    </div>
  );
}
