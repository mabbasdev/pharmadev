import { requireWorkspace } from "@/lib/auth/access";
import { featureState } from "@/lib/features/definitions";
import { readCustomerDirectory } from "@/lib/inventory/shop";
import { requireInventoryProject } from "../../inventory/_ledger/page-data";
import { CustomerDirectory } from "../_directory/directory";
export default async function Page(){const project=await requireInventoryProject();
  const {seller}=await requireWorkspace();
  return <CustomerDirectory restricted={seller} {...await readCustomerDirectory(featureState("customer_delivery_locations",project.policies)==="available",!seller)}/>;}
