import { readCustomerDirectory } from "@/lib/inventory/shop";
import { requireInventoryProject } from "../../inventory/_ledger/page-data";
import { GroupDirectory } from "../_directory/directory";
export default async function Page(){await requireInventoryProject();const {groups}=await readCustomerDirectory();return <GroupDirectory groups={groups}/>;}
