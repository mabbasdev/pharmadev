import { requireStaff } from "@/lib/auth/access";
import { readSellers } from "@/lib/sellers/data";
import { Header,panelStyle } from "../../inventory/_ledger/ui";
import { PasswordForm } from "../../sellers/forms";

export default async function SecurityPage(){
  await requireStaff();
  const sellers=(await readSellers()).filter(s=>!s.archived_at);
  return <main className="max-w-4xl space-y-5">
    <Header title="Security Settings" description="Change your password or reset a seller’s password."/>
    <section className={panelStyle}><h2 className="mb-4 font-semibold">Your password</h2><PasswordForm/></section>
    <section className={panelStyle}><h2 className="mb-4 font-semibold">Seller password reset</h2>
      {sellers.length?<PasswordForm sellers={sellers}/>:<p className="text-sm text-muted-foreground">Add a seller before assigning a replacement password.</p>}
    </section>
  </main>;
}
