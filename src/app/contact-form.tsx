"use client";

import { useState, type FormEvent } from "react";

const control = "min-h-11 min-w-0 w-full rounded-lg border border-[#587060] bg-[#101c17] px-3 py-2 text-[#f3f7e9] outline-none placeholder:text-[#adbeb0] focus-visible:border-[#d8f478] focus-visible:ring-2 focus-visible:ring-[#d8f478]/40";

export function ContactForm() {
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string }>();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (pending) return;
    setPending(true);
    setFeedback(undefined);
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(form))),
      });
      const result = await response.json() as { message: string };
      setFeedback({ ok: response.ok, message: result.message });
      if (response.ok) form.reset();
    } catch {
      setFeedback({ ok: false, message: "We could not send your request. Please try again." });
    } finally {
      setPending(false);
    }
  }
  return <form className="mt-5 space-y-4" onSubmit={submit}>
    <fieldset disabled={pending} className="min-w-0 space-y-4 text-sm font-medium">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid min-w-0 gap-1.5">Full name<input className={control} name="name" autoComplete="name" required minLength={2} maxLength={100}/></label>
        <label className="grid min-w-0 gap-1.5">Company<input className={control} name="company" autoComplete="organization" required minLength={2} maxLength={120}/></label>
      </div>
      <label className="grid gap-1.5">Work email<input className={control} name="email" type="email" autoComplete="email" required maxLength={160}/></label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid min-w-0 gap-1.5">Phone (optional)<input className={control} name="phone" type="tel" autoComplete="tel" maxLength={32}/></label>
        <label className="grid min-w-0 gap-1.5">I’m interested in<select className={control} name="interest" defaultValue="" required>
          <option value="" disabled>Select an option</option><option value="demo">Product demo</option><option value="installation">Installation</option><option value="both">Demo and installation</option>
        </select></label>
      </div>
      <label className="grid gap-1.5">What do you need? (optional)<textarea className={control} name="message" rows={3} maxLength={1500} placeholder="Tell us about your distribution business."/></label>
      <div hidden><label>Website<input name="website" autoComplete="off" tabIndex={-1}/></label></div>
      <p className="text-xs leading-relaxed text-[#bac8bd]">We’ll use these details to respond to your request.</p>
      <button type="submit" className="min-h-11 w-full rounded-lg bg-[#d8f478] px-4 py-2.5 font-bold text-[#152017] hover:bg-[#e5ffa4] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d8f478] disabled:opacity-70">
        {pending ? "Sending…" : "Send request"}
      </button>
    </fieldset>
    {feedback && <p role={feedback.ok ? "status" : "alert"} className={feedback.ok ? "text-sm text-[#d8f478]" : "text-sm text-[#ffc4b9]"}>{feedback.message}</p>}
  </form>;
}
