import "server-only";

import { featureGroups, routeFeatureState } from "./definitions";
import { readProjectSettings } from "./settings";

export async function moduleLanding(modulePath: string, preferred: string) {
  const policies = (await readProjectSettings())?.policies ?? {};
  if (routeFeatureState(preferred, policies) === "available") return preferred;
  const children = featureGroups.find(({ feature }) => feature.path === modulePath)?.children ?? [];
  const paths = children.flatMap(({ path }) => path ? [path] : []);
  return paths.find((path) => routeFeatureState(path, policies) === "available")
    ?? paths.find((path) => routeFeatureState(path, policies) === "disabled")
    ?? "/dashboard";
}
