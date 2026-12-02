import { ThermalReceipt } from "@/app/(dashboard)/sales/thermal-receipt";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <ThermalReceipt id={(await params).id} path="/sales/invoices" />;
}
