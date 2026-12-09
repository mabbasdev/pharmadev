import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function FormSection({title, description, icon:Icon, className, children}:{
  title:string; description?:string; icon:LucideIcon; className?:string; children:ReactNode;
}){
  return <section className={cn("min-w-0 overflow-hidden rounded-2xl border border-border bg-card",className)}>
    <div className="flex items-start gap-3 border-b border-border bg-muted/20 px-4 py-4 sm:px-5">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Icon className="size-[18px]" aria-hidden/></span>
      <div><h2 className="font-semibold leading-6">{title}</h2>{description&&<p className="text-sm text-muted-foreground">{description}</p>}</div>
    </div>
    <div className="space-y-4 p-4 sm:p-5">{children}</div>
  </section>;
}
