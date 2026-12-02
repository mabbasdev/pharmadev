"use client";

import { createContext, useContext } from "react";
import { formatCurrency as formatAmount } from "@/lib/utils";
import { defaultCurrency } from "@/lib/settings/currencies";
import { featureState, routeFeatureState, type FeaturePolicies } from "@/lib/features/definitions";

const SettingsContext = createContext({ currency: defaultCurrency as string, policies: {} as FeaturePolicies });

export function ProjectSettings({ currency, policies, children }: {
  currency: string; policies: FeaturePolicies; children: React.ReactNode;
}) {
  return <SettingsContext.Provider value={{ currency, policies }}>{children}</SettingsContext.Provider>;
}

export function useProjectSettings() {
  return useContext(SettingsContext);
}

export function useFeatureAccess() {
  const { policies } = useProjectSettings();
  return (path: string) => routeFeatureState(path, policies);
}

export function useMedicineImages() {
  return featureState("medicine_images", useProjectSettings().policies) === "available";
}

export function useCurrencyFormatter() {
  const { currency } = useProjectSettings();
  return (amount: number | string) => formatAmount(amount, currency);
}
