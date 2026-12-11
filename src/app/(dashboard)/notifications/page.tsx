import { requireWorkspace } from "@/lib/auth/access";
import { NotificationsFeed } from "@/components/layout/WorkspaceNotifications";
import { readWorkspaceNotifications } from "@/lib/inventory/notifications";
import { requireInventoryProject } from "../inventory/_ledger/page-data";
import { ActionLink,Header } from "../inventory/_ledger/ui";

export default async function Page(){
  const {seller}=await requireWorkspace();
  const {policies}=await requireInventoryProject();
  return <main className="space-y-5"><Header title="Notifications" description={seller?"New sales from your workspace activity.":"Expiry, stock and recent posted activity."}
    actions={seller?undefined:<ActionLink href="/settings/notifications">Alert settings</ActionLink>}/>
    <NotificationsFeed salesOnly={seller} initial={await readWorkspaceNotifications(policies)}/>
  </main>;
}
