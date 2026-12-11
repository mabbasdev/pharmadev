"use server";

import { randomBytes,randomUUID } from "node:crypto";
import { hashPassword,verifyPassword } from "better-auth/crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStaff,requireWorkspace } from "@/lib/auth/access";
import { adminEmail } from "@/lib/auth/config";
import { developmentConnection } from "@/lib/db/development";
import { sellerShareHash } from "@/lib/sellers/data";

const profile=z.object({name:z.string().trim().min(1).max(160),email:z.string().trim().toLowerCase().pipe(z.email().max(160)),phone:z.string().trim().max(50)});
const passwordSchema=z.string().min(12).max(128);
const value=(form:FormData,key:string)=>String(form.get(key)??"");
const updated=()=>{revalidatePath("/sellers","layout");revalidatePath("/settings/security");revalidatePath("/dashboard");};
type State={message?:string;error?:string;link?:string};

export async function saveSeller(_state:State,form:FormData):Promise<State>{
  await requireStaff();
  const id=value(form,"id"),password=value(form,"password");
  const parsed=profile.safeParse({name:value(form,"name"),email:value(form,"email"),phone:value(form,"phone")});
  if(!parsed.success||parsed.data.email===adminEmail()||(id&&!z.uuid().safeParse(id).success))return {error:"Enter a valid name, email and phone."};
  if(!id&&(!passwordSchema.safeParse(password).success||password!==value(form,"confirm")))return {error:"Enter matching passwords of at least 12 characters."};
  const {sql,distributor}=developmentConnection(),{name,email,phone}=parsed.data;
  try{
    if(id){
      const [row]=await sql`WITH updated AS (
        UPDATE pharmadev_sellers s SET phone=${phone} FROM distributors d
        WHERE d.id=s.distributor_id AND d.code=${distributor} AND s.user_id=${id} AND s.archived_at IS NULL RETURNING s.user_id
      ), identity AS (
        UPDATE pharmadev_auth_user u SET name=${name},email=${email},"updatedAt"=now()
        FROM updated WHERE u.id=updated.user_id RETURNING u.id
      )
      SELECT id FROM identity`;
      if(!row)return {error:"Seller is unavailable."};
    }else{
      const uid=randomUUID(),hash=await hashPassword(password);
      await sql.transaction([
        sql`INSERT INTO pharmadev_auth_user(id,name,email,"emailVerified") VALUES(${uid},${name},${email},true)`,
        sql`INSERT INTO pharmadev_access_account(user_id,role) VALUES(${uid},'staff')`,
        sql`INSERT INTO pharmadev_auth_account(id,"accountId","providerId","userId",password) VALUES(${randomUUID()},${uid},'credential',${uid},${hash})`,
        sql`INSERT INTO pharmadev_sellers(user_id,distributor_id,phone) VALUES(${uid},(SELECT id FROM distributors WHERE code=${distributor}),${phone})`,
      ]);
    }
    updated();return {message:id?"Seller profile saved.":"Seller created. They can now use the workspace login."};
  }catch(error){
    return {error:error && typeof error==="object" && "code" in error && error.code==="23505"?"An account already uses that email.":"Could not save the seller."};
  }
}

export async function setSellerAccess(_state:State,form:FormData):Promise<State>{
  await requireStaff();
  const id=z.uuid().safeParse(value(form,"id")),operation=z.enum(["activate","deactivate","archive"]).safeParse(value(form,"operation"));
  if(!id.success||!operation.success)return {error:"Seller is unavailable."};
  const {sql,distributor}=developmentConnection(),on=operation.data==="activate",archive=operation.data==="archive";
  try {
    const [row]=await sql`WITH target AS (
      UPDATE pharmadev_sellers s SET archived_at=CASE WHEN ${archive} THEN now() ELSE NULL END
      FROM distributors d WHERE d.id=s.distributor_id AND d.code=${distributor} AND s.user_id=${id.data}
      AND s.archived_at IS NULL RETURNING s.user_id
    ), access AS (
      UPDATE pharmadev_access_account a SET revoked_at=CASE WHEN ${on} THEN NULL ELSE now() END,
        reason=CASE WHEN ${on} THEN '' ELSE 'Your seller account is inactive. Contact the distributor.' END
      FROM target WHERE a.user_id=target.user_id RETURNING a.user_id
    ), sessions AS (
      DELETE FROM pharmadev_auth_session WHERE "userId" IN(SELECT user_id FROM access) AND NOT ${on}
    ), shares AS (
      UPDATE pharmadev_seller_shares SET revoked_at=now() WHERE seller_id IN(SELECT user_id FROM access) AND ${archive} AND revoked_at IS NULL
    )
    SELECT user_id FROM access`;
    if(!row)return {error:"Seller is unavailable."};
    updated();return {message:archive?"Seller archived. Sales and returns remain in history.":on?"Seller activated.":"Seller deactivated and signed out."};
  }catch{return {error:"Could not update seller access."};}
}

export async function changeWorkspacePassword(_state:State,form:FormData):Promise<State>{
  const owner=await requireStaff();
  const password=value(form,"password"),confirm=value(form,"confirm"),id=value(form,"seller");
  if(!passwordSchema.safeParse(password).success||password!==confirm)return {error:"Enter matching passwords of at least 12 characters."};
  const {sql,distributor}=developmentConnection();
  try{
    const current=value(form,"current");
    if(!id&&(!current||current.length>128))return {error:"Enter your current password."};
    if(id&&!z.uuid().safeParse(id).success)return {error:"Seller is unavailable."};
    const uid=id||owner.id;
    const [credential]=await sql`SELECT a.password FROM pharmadev_auth_account a
      WHERE a."userId"=${uid} AND a."providerId"='credential' AND (
        ${!id} OR EXISTS(SELECT FROM pharmadev_sellers s JOIN distributors d ON d.id=s.distributor_id
          WHERE s.user_id=a."userId" AND s.archived_at IS NULL AND d.code=${distributor}))`;
    if(!credential?.password)return {error:"Account is unavailable."};
    if(!id&&!await verifyPassword({hash:credential.password,password:current}))return {error:"Current password is incorrect."};
    const hash=await hashPassword(password);
    const [row]=await sql`WITH updated AS (
      UPDATE pharmadev_auth_account a SET password=${hash},"updatedAt"=now()
      WHERE a."userId"=${uid} AND a."providerId"='credential' AND a.password=${credential.password}
        AND (${!id} OR EXISTS(SELECT FROM pharmadev_sellers s JOIN distributors d ON d.id=s.distributor_id
          WHERE s.user_id=a."userId" AND s.archived_at IS NULL AND d.code=${distributor}))
      RETURNING a."userId"
    ), removed AS (
      DELETE FROM pharmadev_auth_session WHERE "userId" IN(SELECT "userId" FROM updated)
      RETURNING id
    ) SELECT "userId" FROM updated`;
    if(!row)return {error:"The password changed during this request. Try again."};
    if(!id)return {message:"Password updated. Sign in with the new password."};
    return {message:"Seller password reset. Existing sessions were signed out."};
  }catch{return {error:"Could not change the password."};}
}

export async function updateSellerTask(form:FormData){
  const {user,seller}=await requireWorkspace();
  if(!seller)return;
  const {sql}=developmentConnection(),id=value(form,"id"),action=value(form,"operation");
  if(action==="add"){
    const title=value(form,"title").trim();
    if(title&&title.length<=240)await sql`INSERT INTO pharmadev_seller_tasks(user_id,title) VALUES(${user.id},${title})`;
  }else if(z.uuid().safeParse(id).success){
    if(action==="delete")await sql`DELETE FROM pharmadev_seller_tasks WHERE id=${id} AND user_id=${user.id}`;
    if(action==="toggle")await sql`UPDATE pharmadev_seller_tasks SET completed=NOT completed WHERE id=${id} AND user_id=${user.id}`;
  }
  revalidatePath("/dashboard");
}

export async function changeSellerShare(_state:State,form:FormData):Promise<State>{
  await requireStaff();
  const id=z.uuid().safeParse(value(form,"id"));
  if(!id.success)return {error:"Seller is unavailable."};
  const {sql,distributor}=developmentConnection();
  const token=randomBytes(32).toString("base64url");
  try {
    let row;
    if(value(form,"operation")==="revoke"){
      const key=value(form,"key");
      if(!/^[a-f0-9]{64}$/.test(key))return {error:"Link is unavailable."};
      [row]=await sql`UPDATE pharmadev_seller_shares l SET revoked_at=now()
        FROM pharmadev_sellers s JOIN distributors d ON d.id=s.distributor_id
        WHERE s.user_id=l.seller_id AND d.code=${distributor} AND s.user_id=${id.data} AND l.token_hash=${key} AND l.revoked_at IS NULL RETURNING l.token_hash`;
    }else{
      const hours=z.coerce.number().int().min(1).max(720).safeParse(value(form,"hours"));
      const origin=new URL(process.env.APP_PUBLIC_URL??"");
      if(!hours.success||!["https:","http:"].includes(origin.protocol)||origin.username||origin.password)
        return {error:"Set a link lifetime from 1 to 720 hours and configure APP_PUBLIC_URL."};
      [row]=await sql`INSERT INTO pharmadev_seller_shares(token_hash,seller_id,expires_at)
        SELECT ${sellerShareHash(token)},s.user_id,now()+make_interval(hours=>${hours.data}::int)
        FROM pharmadev_sellers s JOIN distributors d ON d.id=s.distributor_id
        WHERE d.code=${distributor} AND s.user_id=${id.data} FOR SHARE OF s RETURNING token_hash`;
      if(row){updated();return {message:"Read-only link created. Copy it now.",link:new URL(`/shared/seller-sales/${token}`,origin).href};}
    }
    if(!row)return {error:"Link or seller is unavailable."};
    updated();return {message:"Link revoked."};
  }catch{return {error:"Could not update the link. Check the public URL configuration."};}
}
