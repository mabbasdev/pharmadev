"use client";

import { useState, useTransition } from "react";
import { Switch } from "@/components/ui/switch";
import { setFeaturePolicy } from "./actions";
import type { FeaturePolicy, FeatureState } from "@/lib/features/definitions";

export default function FeatureToggle({ featureKey, label, policy, state }: {
  featureKey: string; label: string; policy: FeaturePolicy; state: FeatureState;
}) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState("");

  function save(field: "hidden" | "enabled", value: boolean) {
    setMessage("");
    startTransition(async () => {
      try {
        setMessage(await setFeaturePolicy(featureKey, field, value) ?? "");
      } catch {
        setMessage("Could not save this setting. Try again.");
      }
    });
  }

  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:justify-end">
        <span aria-live="polite" className="text-xs capitalize text-muted-foreground">{pending ? "Saving…" : state}</span>
        <label className="inline-flex min-h-8 items-center gap-2 text-sm">
          <span>Hide</span>
          <Switch aria-label={`Hide ${label}`} checked={policy.hidden} disabled={pending} onCheckedChange={(value) => save("hidden", value)} />
        </label>
        <label className="inline-flex min-h-8 items-center gap-2 text-sm">
          <span>Disable</span>
          <Switch aria-label={`Disable ${label}`} checked={!policy.enabled} disabled={pending} onCheckedChange={(value) => save("enabled", !value)} />
        </label>
      </div>
      {message && <p role="alert" className="text-xs text-destructive sm:text-right">{message}</p>}
    </div>
  );
}
