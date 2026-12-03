import "server-only";
import { cookies } from "next/headers";
import { developmentConnection } from "@/lib/db/development";

const cookieName="pharmadev-transactions-profile";
const uuid=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
export async function readTransactionColumns() {
  const profile=(await cookies()).get(cookieName)?.value;
  if(!profile||!uuid.test(profile))return ["Method","Currency"];
  const {sql,distributor}=developmentConnection();
  const [row]=await sql`SELECT p.hidden_columns::text FROM customer_transaction_preferences p JOIN distributors d ON d.id=p.distributor_id
    WHERE d.code=${distributor} AND p.profile_id=${profile}`;
  return row?JSON.parse(row.hidden_columns) as string[]:["Method","Currency"];
}
export async function writeTransactionColumns(hidden:string[]) {
  const jar=await cookies();
  const stored=jar.get(cookieName)?.value;
  const profile=stored&&uuid.test(stored)?stored:crypto.randomUUID();
  const {sql,distributor}=developmentConnection();
  await sql`INSERT INTO customer_transaction_preferences(distributor_id,profile_id,hidden_columns)
    SELECT id,${profile},${JSON.stringify(hidden)}::jsonb FROM distributors WHERE code=${distributor}
    ON CONFLICT(distributor_id,profile_id) DO UPDATE SET hidden_columns=excluded.hidden_columns`;
  if(stored!==profile)jar.set(cookieName,profile,{httpOnly:true,sameSite:"lax",maxAge:31536000,path:"/"});
}
