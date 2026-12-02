import type { TemplateItem } from "./ledger-types";

export function itemTotal(items: Pick<TemplateItem, "quantity" | "unitPrice">[]): string | null {
  let amount = BigInt(0);
  for (const item of items) {
    if (item.unitPrice == null || !/^\d+(\.\d{1,4})?$/.test(item.unitPrice) || !Number.isSafeInteger(item.quantity)) return null;
    const [whole, fractional = ""] = item.unitPrice.split(".");
    amount += BigInt(whole + fractional.padEnd(4, "0")) * BigInt(item.quantity);
  }
  const scaled=amount.toString().padStart(5,"0");
  return scaled.slice(0,-4)+"."+scaled.slice(-4);
}
