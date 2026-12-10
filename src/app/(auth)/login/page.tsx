import PasswordLogin from "@/components/layout/PasswordLogin";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const { denied } = await searchParams;
  return <div className="space-y-3">
    {denied === "1" && <p role="status" className="rounded-lg border bg-card p-3 text-sm">Your session or browser access is no longer active. Sign in for details.</p>}
    <PasswordLogin/>
  </div>;
}
