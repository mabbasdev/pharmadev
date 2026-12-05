import type { PurchaseDraft } from "@/lib/inventory/ledger-types";
import { purchaseOrderDocumentData } from "../document-data";
import { DownloadOrder } from "./download-order";
import { ActionLink } from "@/app/(dashboard)/inventory/_ledger/ui";

export async function PurchaseOrderDocumentControls({order}:{order:PurchaseDraft}){
  const data=await purchaseOrderDocumentData(order);
  return <><DownloadOrder data={data}/>{data.shareUrl&&<ActionLink href={data.shareUrl}>Open shareable order</ActionLink>}</>;
}
