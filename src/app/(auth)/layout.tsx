export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <main className="grid min-h-dvh place-items-center bg-[#003032] px-5 py-10 text-white">
    <div className="w-full max-w-md">
      {children}
    </div>
  </main>;
}
