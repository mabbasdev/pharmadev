import { NotificationsFeed } from "@/components/layout/WorkspaceNotifications";
import { readWorkspaceNotifications } from "@/lib/inventory/notifications";
import { requireInventoryProject } from "../inventory/_ledger/page-data";
import { ActionLink,Header } from "../inventory/_ledger/ui";

export default async function Page(){
  const {policies}=await requireInventoryProject();
  return <main className="space-y-5"><Header title="Notifications" description="Expiry, stock and recent posted activity."
    actions={<ActionLink href="/settings/notifications">Alert settings</ActionLink>}/>
    <NotificationsFeed initial={await readWorkspaceNotifications(policies)}/>
  </main>;
}
