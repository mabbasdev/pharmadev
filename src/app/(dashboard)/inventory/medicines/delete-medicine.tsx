"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { deleteMedicine } from "./actions";
import { catalogPath } from "./routes";

export function DeleteMedicineDialog({ medicine, onClose, redirectToList = false }: {
  medicine: { id: string; name: string } | null;
  onClose: () => void;
  redirectToList?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function confirm() {
    if (!medicine) return;
    startTransition(async () => {
      try {
        const error = await deleteMedicine(medicine.id);
        if (error) { toast.error(error); return; }
        toast.success("Medicine removed from the catalog.");
        onClose();
        if (redirectToList) router.replace(catalogPath);
      } catch {
        toast.error("Could not remove the medicine. Try again.");
      }
    });
  }

  return (
    <AlertDialog open={medicine !== null} onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
      <AlertDialogContent className="max-w-md border-border bg-card p-0 text-foreground">
        <AlertDialogHeader className="space-y-3 p-5 text-left sm:p-6">
          <span className="grid size-11 place-items-center rounded-xl border border-destructive/20 bg-destructive/10 text-destructive"><Trash2 aria-hidden className="size-5" /></span>
          <AlertDialogTitle className="text-foreground">Delete medicine?</AlertDialogTitle>
          <AlertDialogDescription className="text-muted-foreground">
            Remove <strong className="font-semibold text-foreground">{medicine?.name}</strong> from the active catalog. Its record and purchase history are preserved.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="gap-2 border-t border-border bg-muted/35 px-5 py-4 sm:px-6">
          <AlertDialogCancel className="border-border bg-card text-foreground hover:bg-muted focus-visible:ring-primary" disabled={pending}>Cancel</AlertDialogCancel>
          <Button variant="destructive" className="dark:text-background" disabled={pending} onClick={confirm}><Trash2 />{pending ? "Deleting…" : "Delete medicine"}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function DeleteMedicineButton({ medicine }: { medicine: { id: string; name: string } }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" className="text-destructive" onClick={() => setOpen(true)}><Trash2 /> Delete</Button>
      <DeleteMedicineDialog medicine={open ? medicine : null} onClose={() => setOpen(false)} redirectToList />
    </>
  );
}
