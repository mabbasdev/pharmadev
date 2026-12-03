import { featureState } from "@/lib/features/definitions";
import { readCustomerDirectory } from "@/lib/inventory/shop";
import { requireInventoryProject } from "../../inventory/_ledger/page-data";
import { CustomerDirectory } from "../_directory/directory";
export default async function Page(){const project=await requireInventoryProject();
  return <CustomerDirectory {...await readCustomerDirectory(featureState("customer_delivery_locations",project.policies)==="available",true)}/>;}
