export type PricingTier = "regular" | "warranty";

type CustomerLicense = {
  kind: string;
  license_number?: string | null;
  license_expires_on?: string | null;
  archived_at?: string | null;
  deleted_at?: string | null;
};

const businessDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit",
});

export function customerPricingTier(customer: CustomerLicense | null | undefined, now = new Date()): PricingTier {
  const businessDate = businessDateFormatter.format(now);
  return customer?.kind === "pharmacy" && !customer.archived_at && !customer.deleted_at && customer.license_number?.trim()
    && (!customer.license_expires_on || customer.license_expires_on >= businessDate) ? "warranty" : "regular";
}

export const pricingTierLabel = { regular: "Regular pricing", warranty: "Warranty pricing" } as const;
