import { OfflineCheckoutStatus } from "@/components/layout/OfflineCheckoutStatus";
import { requireWorkspace } from "@/lib/auth/access";
import ClientNotices from "@/components/layout/ClientNotices";
import ActiveAlertDigests from "@/components/layout/ActiveAlertDigests";
import AppLayout from "@/components/layout/AppLayout";
import { localPostgresEnabled } from "@/lib/db/local-postgres";
import { alertMailSettings } from "@/lib/inventory/alert-mail";

import { readOperatorHeader } from "@/lib/operator-profile";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const {seller,user} = await requireWorkspace();
  const emailConfigured = Boolean(!localPostgresEnabled()&&process.env.DATABASE_URL && alertMailSettings()?.sender);

  const operator = await readOperatorHeader().catch(() => null);
  return <AppLayout operator={operator ? {...operator,seller} : null}>
    {emailConfigured && <ActiveAlertDigests />}
    <ClientNotices/>
    {localPostgresEnabled()&&<OfflineCheckoutStatus sellerId={seller?user.id:null}/>}
    {children}
  </AppLayout>;
}
