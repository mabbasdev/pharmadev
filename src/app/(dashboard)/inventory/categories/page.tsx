import { developmentConnection } from "@/lib/db/development";
import { requireInventoryProject } from "../_ledger/page-data";
import CategoriesClient,{type Category} from "./categories-client";

export default async function CategoriesPage() {
  await requireInventoryProject();
  const {sql,distributor}=developmentConnection();
  const rows=await sql`SELECT c.id,c.name,c.description,c.image,
    (SELECT count(*)::int FROM medicines m WHERE m.distributor_id=c.distributor_id AND m.category_id=c.id AND m.archived_at IS NULL) AS "medicineCount"
    FROM medicine_categories c JOIN distributors d ON d.id=c.distributor_id WHERE d.code=${distributor} ORDER BY c.name` as Category[];
  return <CategoriesClient categories={rows.map(row=>({...row,image:row.image||"/img/categories/all.png"}))}/>;
}
