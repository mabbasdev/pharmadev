"use client";

import { useState,useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { publishWorkspaceChange } from "@/lib/workspace-sync";
import { CatalogSelect } from "../medicines/catalog-fields";
import { panelStyle } from "../_ledger/ui";
import { moveCategoryMedicines } from "./actions";

export function ReassignCategory({source,medicineIds,targets}:{
  source:string;medicineIds:string[];targets:{value:string;label:string}[];
}) {
  const [destination,setDestination]=useState("");
  const [pending,start]=useTransition();
  const router=useRouter();
  if(!medicineIds.length)return null;
  return <form className={panelStyle} onSubmit={event=>{
    event.preventDefault();
    start(async()=>{
      try{
        const result=await moveCategoryMedicines({source,destination,medicineIds});
        if(result.error){toast.error(result.error);return;}
        publishWorkspaceChange();
        router.refresh();
        toast.success(`${result.moved} medicines moved. You can now delete the empty category.`);
      }catch{toast.error("Could not confirm reassignment. Reload the category before retrying.");}
    });
  }}>
    <div className="grid gap-3">
      <div>
        <h2 className="font-semibold">Reassign all medicines</h2>
        <p className="text-sm text-muted-foreground">Archived medicines move with the catalog so the old category can be deleted.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <CatalogSelect label="Destination category" placeholder="Choose a category" items={targets}
          value={destination} onChange={setDestination}/>
        <Button type="submit" disabled={!destination||pending}>Move all {medicineIds.length} medicines</Button>
      </div>
    </div>
  </form>;
}
