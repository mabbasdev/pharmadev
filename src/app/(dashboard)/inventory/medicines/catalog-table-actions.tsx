"use client";

import { useState, useTransition } from "react";
import { Download, Link2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { createMedicineShare } from "./share-action";
import { popupItem, popupSurface } from "./catalog-fields";
import type { CatalogColumnKey } from "@/lib/inventory/catalog-columns";
import type { CatalogSelection } from "@/lib/inventory/catalog-selection";

export function CatalogTableActions({ selection, columns }: { selection: CatalogSelection; columns: CatalogColumnKey[] }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const params = new URLSearchParams({ ...selection, columns: columns.join(",") });

  function generate() {
    setUrl("");
    setError("");
    startTransition(async () => {
      try {
        const result = await createMedicineShare({ ...selection, columns });
        if (result.url) setUrl(result.url);
        else setError(result.error ?? "Could not create a link. Try again.");
      } catch {
        setError("Could not create a link. Try again.");
      }
    });
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Read-only link copied.");
    } catch {
      toast.error("Select and copy the link from the field.");
    }
  }

  return <div className="flex flex-wrap gap-2">
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button variant="outline"><Download /> Download</Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={popupSurface}>
        <DropdownMenuItem asChild className={popupItem}>
          <a href={`/inventory/medicines/export?format=pdf&${params}`}>Download PDF</a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className={popupItem}>
          <a href={`/inventory/medicines/export?format=xlsx&${params}`}>Download Excel</a>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    <Button variant="outline" onClick={() => { setOpen(true); generate(); }}><Link2 /> Read-only link</Button>
    <Dialog open={open} onOpenChange={value => { if (!pending) setOpen(value); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Share filtered medicines</DialogTitle>
          <DialogDescription>Anyone with the link can view the matching catalog for seven days. Purchase costs are excluded.</DialogDescription>
        </DialogHeader>
        {pending && <p role="status" className="text-sm">Creating link…</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {url && <div className="flex flex-wrap gap-2">
          <Input className="min-w-0 flex-1" aria-label="Read-only catalog link" value={url} readOnly onFocus={event => event.target.select()} />
          <Button type="button" onClick={copy}>Copy link</Button>
        </div>}
      </DialogContent>
    </Dialog>
  </div>;
}
