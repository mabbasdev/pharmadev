import ActiveAlertDigests from "@/components/layout/ActiveAlertDigests";
import AppLayout from "@/components/layout/AppLayout";
import { alertMailSettings } from "@/lib/inventory/alert-mail";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const emailConfigured = Boolean(process.env.DATABASE_URL && alertMailSettings()?.sender);

  return <AppLayout>
    {emailConfigured && <ActiveAlertDigests />}
    {children}
  </AppLayout>;
}
