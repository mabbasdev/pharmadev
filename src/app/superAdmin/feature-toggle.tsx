"use client";

import { useState, useTransition } from "react";
import { Switch } from "@/components/ui/switch";
import type { FeatureKey } from "@/lib/features/definitions";
import { setFeatureEnabled } from "./actions";

export default function FeatureToggle({ featureKey, enabled }: { featureKey: FeatureKey; enabled: boolean }) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  function update(next: boolean) {
    setMessage(null);
    startTransition(async () => {
      try {
        const error = await setFeatureEnabled(featureKey, next);
        setMessage(error ? { text: error, error: true } : { text: "Saved", error: false });
      } catch {
        setMessage({ text: "The request failed. Try again.", error: true });
      }
    });
  }

  return (
    <div className="space-y-1 sm:text-right">
      <div className="flex items-center gap-3 sm:justify-end">
        <span id={`${featureKey}-status`} className="text-sm text-muted-foreground">
          {pending ? "Saving…" : enabled ? "Enabled" : "Disabled"}
        </span>
        <Switch checked={enabled} disabled={pending} onCheckedChange={update}
          aria-labelledby={`${featureKey}-label`} aria-describedby={`${featureKey}-description ${featureKey}-status`} />
      </div>
      {message && <p role={message.error ? "alert" : "status"} className={`text-xs ${message.error ? "text-destructive" : "text-muted-foreground"}`}>{message.text}</p>}
    </div>
  );
}
