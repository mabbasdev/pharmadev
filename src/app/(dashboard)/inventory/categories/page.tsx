import { developmentConnection } from "@/lib/db/development";
import { requireInventoryProject } from "../_ledger/page-data";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ActionLink,Header,LedgerTable } from "../_ledger/ui";
import { ReassignCategory } from "./reassign-category";
import CategoriesClient,{type Category} from "./categories-client";

export default async function CategoriesPage({searchParams}:{searchParams:Promise<{category?:string}>}) {
  await requireInventoryProject();
  const {sql,distributor}=developmentConnection();
  const {category}=await searchParams;
  const rows=await sql`SELECT c.id,c.name,c.description,c.image,
    (SELECT count(*)::int FROM medicines m WHERE m.distributor_id=c.distributor_id AND m.category_id=c.id) AS "medicineCount"
    FROM medicine_categories c JOIN distributors d ON d.id=c.distributor_id WHERE d.code=${distributor} ORDER BY c.name` as Category[];
  if(category){
    const source=rows.find(row=>row.id===category);
    if(!z.uuid().safeParse(category).success||!source)notFound();
    const medicines=await sql`SELECT m.id,m.name,m.sku,m.status,m.archived_at IS NOT NULL AS archived
      FROM medicines m JOIN distributors d ON d.id=m.distributor_id
      WHERE d.code=${distributor} AND m.category_id=${category} ORDER BY m.name,m.id` as {id:string;name:string;sku:string;status:string;archived:boolean}[];
    return <main className="space-y-5">
      <Header title={source.name} description={`${medicines.length} medicines in this category`}
        actions={<ActionLink href="/inventory/categories">Back to categories</ActionLink>}/>
      <ReassignCategory source={category} medicineIds={medicines.map(medicine=>medicine.id)}
        targets={rows.filter(row=>row.id!==source.id).map(row=>({value:row.id,label:row.name}))}/>
      <LedgerTable title="Category medicines" columns={["Medicine","SKU","Status"]}
        rows={medicines.map(medicine=>[medicine.name,medicine.sku,medicine.archived?"Archived":medicine.status])}/>
    </main>;
  }
  return <CategoriesClient categories={rows.map(row=>({...row,image:row.image||"/img/categories/all.png"}))}/>;
}
