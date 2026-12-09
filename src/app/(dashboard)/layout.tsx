import ActiveAlertDigests from "@/components/layout/ActiveAlertDigests";
import AppLayout from "@/components/layout/AppLayout";
import { alertMailSettings } from "@/lib/inventory/alert-mail";

import { readOperatorHeader } from "@/lib/operator-profile";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const emailConfigured = Boolean(process.env.DATABASE_URL && alertMailSettings()?.sender);

  const operator = await readOperatorHeader().catch(() => null);
  return <AppLayout operator={operator}>
    {emailConfigured && <ActiveAlertDigests />}
    {children}
  </AppLayout>;
}
