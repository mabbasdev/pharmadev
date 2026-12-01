"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { ImagePlus, RotateCcw, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import Image from "next/image";

const accept = "image/jpeg,image/png,image/webp";

export function MedicineImageInput({ slot, currentUrl, enabled }: {
  slot: number;
  currentUrl?: string;
  enabled: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const objectUrl = useRef<string | null>(null);
  const [selection, setSelection] = useState<{ url: string; name: string } | null>(null);
  const [remove, setRemove] = useState(false);
  const [error, setError] = useState("");
  const id = `image-${slot}`;
  const primary = slot === 1;
  const title = primary ? "Primary image" : `Secondary image ${slot - 1}`;

  useEffect(() => () => {
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
  }, []);

  function clearPreview() {
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = null;
    setSelection(null);
  }

  function selectImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    clearPreview();

    if (!accept.split(",").includes(file.type) || file.size === 0 || file.size > 4 * 1024 * 1024) {
      event.target.value = "";
      setError("Choose a JPEG, PNG, or WebP image up to 4 MB.");
      return;
    }

    const url = URL.createObjectURL(file);
    objectUrl.current = url;
    setSelection({ url, name: file.name });
    setRemove(false);
    setError("");
  }

  function clearSelection() {
    if (input.current) input.current.value = "";
    clearPreview();
    setError("");
  }

  const preview = selection?.url ?? (remove ? undefined : currentUrl);
  return (
    <div className={cn("min-w-0 rounded-xl border border-border bg-background p-3 transition-colors",
      enabled && "hover:border-primary/35", primary && "sm:col-span-2")}>
      <div className="flex items-stretch gap-3">
        <div data-image-tile className="relative grid min-h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-lg bg-primary/8 text-primary sm:w-24">
          {preview || (primary && !remove) ? (
            <Image unoptimized fill loading={primary ? "eager" : "lazy"} sizes="96px" src={preview || "/img/medicine-placeholder.png"}
              alt={preview ? `${title} preview` : "Default medicine image"} className="object-cover" />
          ) : <ImagePlus aria-hidden className="size-5" />}
        </div>
        <div className="min-w-0 flex-1">
          <p id={`${id}-title`} className="text-sm font-semibold leading-5">{title}</p>
          <p className="mt-0.5 truncate text-xs leading-5 text-muted-foreground" title={selection?.name} aria-live="polite">
            {selection?.name ?? (remove ? "Marked for removal" : currentUrl ? "Saved image" : primary ? "Default image" : "No image selected")}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
            {enabled && (
              <div className="relative">
                <input ref={input} id={id} name={id} type="file" accept={accept} className="peer sr-only"
                  aria-labelledby={`${id}-title ${id}-pick`} aria-describedby={error ? `${id}-error` : "medicine-image-help"}
                  onChange={selectImage} />
                <label htmlFor={id} id={`${id}-pick`}
                  className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary/35 hover:bg-primary/10 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary peer-disabled:pointer-events-none peer-disabled:opacity-50">
                  <Upload aria-hidden className="size-3.5 shrink-0" /> {selection || (currentUrl && !remove) ? "Replace image" : "Choose image"}
                </label>
              </div>
            )}
            {selection ? (
              <Button type="button" size="sm" variant="ghost" className="min-h-9 px-2 text-xs" onClick={clearSelection}><X /> Clear selection</Button>
            ) : currentUrl && (
              <Button type="button" size="sm" variant="ghost" className={cn("min-h-9 px-2 text-xs", !remove && "text-destructive dark:text-destructive")}
                onClick={() => { setRemove(!remove); setError(""); }}>
                {remove ? <RotateCcw /> : <X />}{remove ? "Keep saved image" : "Remove image"}
              </Button>
            )}
          </div>
        </div>
      </div>
      {remove && <input type="hidden" name={`remove-image-${slot}`} value="on" />}
      {error && <p id={`${id}-error`} role="alert" className="mt-2 text-xs leading-5 text-destructive">{error}</p>}
    </div>
  );
}
