import { readCustomerDirectory } from "@/lib/inventory/shop";
import { requireInventoryProject } from "../../inventory/_ledger/page-data";
import { CustomerDirectory } from "../_directory/directory";
export default async function Page(){await requireInventoryProject();return <CustomerDirectory {...await readCustomerDirectory()}/>;}
