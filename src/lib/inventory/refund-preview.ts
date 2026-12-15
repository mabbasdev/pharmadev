import { invoiceUnits } from "./invoice-arithmetic";

export type RefundAllocation = {
  id: string;
  sold: number;
  remaining: number;
  net: string;
  tax: string | null;
  previously_credited_net: string;
  previously_credited_tax: string;
};

function roundShare(total: bigint, fraction: bigint, denominator: bigint, increment: bigint) {
  const divisor = denominator * increment;
  return ((total * fraction * BigInt(2) + divisor) / (BigInt(2) * divisor)) * increment;
}

export function previewItemCredit(
  lines: RefundAllocation[],
  quantities: Record<string, number>,
  original: { net: string; tax: string; creditedNet: string; creditedTax: string; balance: string },
) {
  const originalNet = invoiceUnits(original.net), originalTax = invoiceUnits(original.tax);
  const increment = originalNet % BigInt(100) || originalTax % BigInt(100) ? BigInt(1) : BigInt(100);
  let net = BigInt(0), tax = BigInt(0);
  for (const line of lines) {
    const quantity = quantities[line.id] ?? 0;
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > line.remaining) continue;
    const sold = BigInt(line.sold), through = BigInt(line.sold - line.remaining + quantity);
    const share = (amount: string) => through === sold
      ? invoiceUnits(amount)
      : roundShare(invoiceUnits(amount), through, sold, increment);
    net += share(line.net) - invoiceUnits(line.previously_credited_net);
    if (line.tax !== null) tax += share(line.tax) - invoiceUnits(line.previously_credited_tax);
  }
  if (net > BigInt(0) && lines.every(line => line.tax === null) && originalNet > BigInt(0)) {
    const cumulative = net + invoiceUnits(original.creditedNet);
    tax = (cumulative === originalNet ? originalTax : roundShare(originalTax, cumulative, originalNet, increment))
      - invoiceUnits(original.creditedTax);
  }
  const credit = net + tax, balance = invoiceUnits(original.balance);
  const againstBalance = credit < balance ? credit : balance;
  return { net, tax, credit, againstBalance, payout: credit - againstBalance };
}
