"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export default function DatabaseTools() {
  const router = useRouter();
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const operation = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
    if (!operation || pending) return;

    setPending(true);
    setStatus("");
    try {
      const response = await fetch("/superAdmin/database", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operation, key: form.get("key"), confirmation: form.get("confirmation") }),
      });
      if (operation === "backup" && response.ok) {
        const url = URL.createObjectURL(await response.blob());
        const link = document.createElement("a");
        link.href = url;
        link.download = "pharmadev-qa-backup.dump";
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 15_000);
        setStatus("QA database backup downloaded.");
        return;
      }
      const result = await response.json();
      setStatus(result.message);
      if (response.ok) router.refresh();
    } catch {
      setStatus("Could not confirm the result. Verify the QA database before retrying.");
    } finally {
      setPending(false);
    }
  }

  const input = "w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground";
  return <section id="database" className="space-y-3 rounded-xl border border-border bg-card p-5">
    <h2 className="text-lg font-bold">QA database tools</h2>
    <p className="text-sm text-muted-foreground">Use the configured QA branch. Download a backup before resetting. After reset, bootstrap the workspace, save your feature settings, insert medicines, then insert basic configuration.</p>
    <form onSubmit={submit}>
      <fieldset disabled={pending} className="space-y-4">
        <label className="block max-w-sm space-y-1 text-sm">QA maintenance key
          <input type="password" name="key" autoComplete="off" required className={input}/>
        </label>
        <div className="flex flex-wrap gap-2">
          <Button value="backup" variant="outline">Download database backup</Button>
          <Button value="bootstrap" variant="outline">Bootstrap workspace</Button>
          <Button value="medicines" variant="outline">Insert all medicine data</Button>
          <Button value="basic-configuration" variant="outline">Insert basic config data</Button>
        </div>
        <div className="space-y-2 border-t border-border pt-3">
          <label className="block max-w-sm space-y-1 text-sm">Type RESET PHARMADEV QA to remove all QA data
            <input type="text" name="confirmation" autoComplete="off" className={input}/>
          </label>
          <Button value="reset" variant="destructive">Reset database data</Button>
        </div>
      </fieldset>
    </form>
    <p role="status" className="text-sm text-muted-foreground">{pending ? "Running QA database operation…" : status}</p>
  </section>;
}
