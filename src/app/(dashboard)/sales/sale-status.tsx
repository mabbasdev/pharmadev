import { cn } from "@/lib/utils";

const tones: Record<string,string> = {
  Paid:"border-success/25 bg-success/10 text-success",
  Partial:"border-warning/25 bg-warning/10 text-warning",
  Unpaid:"border-destructive/25 bg-destructive/10 text-destructive",
  "Partially refunded":"border-warning/25 bg-warning/10 text-warning",
  Refunded:"border-primary/25 bg-primary/10 text-primary",
};

export function SaleStatus({status}: {status:string|null}) {
  return <span className={cn("inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold",tones[status??""]??"bg-muted text-muted-foreground")}><span aria-hidden className="size-1.5 rounded-full bg-current"/>{status??"—"}</span>;
}
