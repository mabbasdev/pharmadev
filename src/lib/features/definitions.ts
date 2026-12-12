import { navigation, type NavItem } from "@/config/navigation";

export type FeaturePolicy = { enabled: boolean; hidden: boolean };
export type FeaturePolicies = Record<string, FeaturePolicy>;
export type FeatureState = "available" | "disabled" | "hidden";

type Feature = {
  key: string;
  label: string;
  path?: string;
  parent?: string;
  description?: string;
  initial?: FeaturePolicy;
};

const special: Record<string, Partial<Feature>> = {
  "/customers/all/history": { key:"customer_change_history",parent:"route_customers_all",description:"Review customer profile changes and lifecycle audit." },
  "/inventory/medicines": { key: "medicine_catalog" },
  "/inventory/medicine-history": { key: "medicine_history" },
  "/inventory/stock": { key: "stock_management", label: "Stock Levels management" },
};

const hiddenByDefault = new Set(["/inventory/medicine-history", "/inventory/adjustments",
  "/sales/quotations", "/prescriptions", "/finance", "/reports/profit-loss", "/reports/tax",
  "/staff", "/settings/tax", "/settings/payment"]);

const unreleasedWorkspacePaths = ["/finance/payments", "/sales/quotations", "/prescriptions", "/staff/members"];

export function unreleasedWorkspacePath(path: string) {
  const pathname = path.split(/[?#]/, 1)[0].toLowerCase();
  return unreleasedWorkspacePaths.some(base => pathname === base || pathname.startsWith(base + "/"));
}

function routeFeature({ href, title }: Pick<NavItem, "href" | "title">, parent?: string): Feature {
  return { path: href, parent, label: title, key: "route" + href.replaceAll(/[/\-]/g, "_"),
    initial: hiddenByDefault.has(href) ? { enabled: true, hidden: true } : undefined, ...special[href] };
}

export const featureGroups = navigation.filter(({ href }) => href !== "/dashboard" && !unreleasedWorkspacePath(href)).map((item) => {
  const feature = routeFeature(item);
  const children = item.children?.filter(({href}) => !unreleasedWorkspacePath(href)).map((child) => routeFeature(child, feature.key)) ?? [];
  if (item.href === "/notifications") children.push({key:"expiry_email_alerts",label:"Expiry alert emails",parent:feature.key,
    description:"Allow the workspace to send expiry reminder digests.",initial:{enabled:true,hidden:false}});
  if (item.href === "/notifications") children.push({key:"stock_email_alerts",label:"Low and out-of-stock emails",parent:feature.key,
    description:"Allow scheduled inventory stock alerts by email."},{key:"stock_in_app_alerts",label:"In-app stock alerts",parent:feature.key,
    description:"Show recurring low and out-of-stock alerts in PharmaDev."});
  if (item.href === "/customers") children.push({key:"customer_profile_images",label:"Customer profile images",parent:"route_customers_all",description:"Allow profile pictures and pharmacy logos."},{key:"customer_public_statements",label:"Public statement links",parent:"route_customers_all",
    description:"Allow 30-day read-only links to customer statement snapshots."},{key:"customer_delivery_locations",label:"Delivery locations",parent:routeFeature({href:"/customers/all",title:"All Customers"},feature.key).key,
    description:"Save delivery addresses and map coordinates."});
  if (item.href === "/sales") children.push({key:"rider_dispatch",label:"Rider dispatch",parent:feature.key,description:"Create Google Maps links for paid deliveries."});
  if (item.href === "/inventory") children.push({
    key: "medicine_images", label: "Medicine images", parent: "medicine_catalog",
    description: "Medicine photos, previews and upload controls.",
  });
  return { feature, children };
});

const features = featureGroups.flatMap(({ feature, children }) => [feature, ...children]);
const featuresByKey = new Map(features.map((feature) => [feature.key, feature]));
const routedFeatures = features.filter((feature) => typeof feature.path === "string")
  .sort((a, b) => b.path!.length - a.path!.length);

export function findFeature(key: unknown) {
  return typeof key === "string" ? featuresByKey.get(key) : undefined;
}

export function routeFeatureFor(path: string) {
  const pathname = path.split(/[?#]/, 1)[0].replace(/\/+$/, "");
  return routedFeatures.find(({ path: base }) => pathname === base || pathname.startsWith(base + "/"));
}

export function featurePolicy(key: string, policies: FeaturePolicies): FeaturePolicy {
  return policies[key] ?? findFeature(key)?.initial ?? { enabled: true, hidden: false };
}

export function featureState(key: string, policies: FeaturePolicies): FeatureState {
  const { enabled, hidden } = featurePolicy(key, policies);
  const parent = findFeature(key)?.parent;
  const inherited = parent ? featureState(parent, policies) : "available";
  if (hidden || inherited === "hidden") return "hidden";
  return !enabled || inherited === "disabled" ? "disabled" : "available";
}

export function routeFeatureState(path: string, policies: FeaturePolicies): FeatureState {
  if (unreleasedWorkspacePath(path)) return "hidden";
  const feature = routeFeatureFor(path);
  return feature ? featureState(feature.key, policies) : "available";
}

export function availableNavigation(items: NavItem[], policies: FeaturePolicies): NavItem[] {
  return items.flatMap((item) => {
    const state = routeFeatureState(item.href, policies);
    if (state === "hidden") return [];
    return [{ ...item, children: state === "disabled" ? undefined : item.children && availableNavigation(item.children, policies) }];
  });
}
