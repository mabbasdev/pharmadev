"use server";

import { hashPassword } from "better-auth/crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminEmail } from "@/lib/auth/config";
import { requireAdmin } from "@/lib/auth/access";
import { encryptCredential } from "@/lib/auth/credentials";
import { developmentConnection } from "@/lib/db/development";

const message = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const services = z.enum(["neon", "imagekit", "better-auth"]);

export async function buildStaffSql(form: FormData) {
  await requireAdmin();
  const email = message(form, "email").toLowerCase();
  const name = message(form, "name");
  const password = String(form.get("password") ?? "");
  if (!z.email().max(160).safeParse(email).success || email === adminEmail() || !name || name.length > 160 ||
      password.length < 12 || password.length > 128) return { error: "Enter a staff name, email, and a password of 12–128 characters." };
  const hash = await hashPassword(password);
  const literal = (value: string) => `convert_from(decode('${Buffer.from(value).toString("hex")}','hex'),'UTF8')`;
  return { sql: `SELECT pharmadev_set_login(\n  ${literal(email)},\n  ${literal(name)},\n  '${hash}',\n  'staff'\n);` };
}

export async function updateClientAccess(form: FormData) {
  await requireAdmin();
  const { sql } = developmentConnection();
  const action = message(form, "action");
  const id = message(form, "id");
  const reason = message(form, "reason").slice(0, 300);
  try {
    if (action === "cap") {
      const limit = z.coerce.number().int().min(1).max(100).safeParse(message(form, "limit"));
      if (!limit.success) return "Enter a browser limit from 1 to 100.";
      const [, changed] = await sql.transaction([
        sql`SELECT singleton FROM pharmadev_client_access WHERE singleton FOR UPDATE`,
        sql`UPDATE pharmadev_client_access SET device_limit=${limit.data} WHERE singleton
          AND (SELECT count(*) FROM pharmadev_access_browser WHERE revoked_at IS NULL)<=${limit.data} RETURNING singleton`,
      ]);
      if (!changed.length) return "Revoke browser access until the number of active browsers fits this limit.";
    } else if (action === "suspend" || action === "resume") {
      await sql`UPDATE pharmadev_client_access SET suspended=${action === "suspend"},reason=${action === "suspend" ? reason : ""} WHERE singleton`;
    } else if (action === "revoke-staff" || action === "restore-staff") {
      if (!z.uuid().safeParse(id).success) return "Invalid account.";
      await sql.transaction([
        sql`SELECT singleton FROM pharmadev_client_access WHERE singleton FOR UPDATE`,
        sql`UPDATE pharmadev_access_account SET revoked_at=CASE WHEN ${action === "revoke-staff"} THEN now() END,
          reason=${action === "revoke-staff" ? reason : ""} WHERE user_id=${id} AND role='staff'`,
        sql`DELETE FROM pharmadev_auth_session WHERE "userId"=${id} AND EXISTS
          (SELECT FROM pharmadev_access_account WHERE user_id=${id} AND role='staff' AND revoked_at IS NOT NULL)`,
      ]);
    } else if (action === "revoke-browser" || action === "restore-browser") {
      if (!/^[a-f0-9]{64}$/.test(id)) return "Invalid browser.";
      const revoke = action === "revoke-browser";
      const [, changed] = await sql.transaction([
        sql`SELECT singleton FROM pharmadev_client_access WHERE singleton FOR UPDATE`,
        sql`UPDATE pharmadev_access_browser SET revoked_at=CASE WHEN ${revoke} THEN now() END WHERE fingerprint=${id}
          AND (${revoke} OR revoked_at IS NULL OR (SELECT count(*) FROM pharmadev_access_browser WHERE revoked_at IS NULL)<
          (SELECT device_limit FROM pharmadev_client_access WHERE singleton)) RETURNING fingerprint`,
        sql`DELETE FROM pharmadev_auth_session session USING pharmadev_browser_session binding
          WHERE ${revoke} AND session.id=binding.session_id AND binding.fingerprint=${id}`,
      ]);
      if (!changed.length) return "This browser could not be restored. Check the available slots.";
    } else if (action === "publish") {
      const title = message(form, "title");
      const body = message(form, "body");
      const kind = z.enum(["message", "alert", "notification"]).safeParse(message(form, "kind"));
      if (!title || title.length > 120 || !body || body.length > 2000 || !kind.success ||
          (id && !z.uuid().safeParse(id).success)) return "Check the title, message, and recipient.";
      const rows = await sql`INSERT INTO pharmadev_admin_notice(recipient,title,body,kind)
        SELECT ${id || null},${title},${body},${kind.data} WHERE ${id}='' OR EXISTS
        (SELECT FROM pharmadev_access_account WHERE user_id=${id} AND role='staff') RETURNING id`;
      if (!rows.length) return "The selected staff account is unavailable.";
    } else if (action === "revoke-notice") {
      if (!z.uuid().safeParse(id).success) return "Invalid notice.";
      await sql`UPDATE pharmadev_admin_notice SET revoked_at=now() WHERE id=${id} AND revoked_at IS NULL`;
    } else if (action === "credential") {
      const service = services.safeParse(id);
      if (!service.success) return "Choose a provider.";
      const value = message(form, "secret");
      if (value && service.data !== "imagekit") return "Update this provider’s live secret in the deployment environment.";
      if (value.length > 2048) return "The replacement value is too long.";
      const encrypted = value ? encryptCredential(service.data, value) : null;
      const clear = form.get("clear") === "on";
      await sql`INSERT INTO pharmadev_deployment_credentials(service,account_label,vault_reference,encrypted_value)
        VALUES (${service.data},${message(form, "account").slice(0, 160)},${message(form, "vault").slice(0, 160)},${clear ? null : encrypted})
        ON CONFLICT(service) DO UPDATE SET account_label=excluded.account_label,vault_reference=excluded.vault_reference,
        encrypted_value=CASE WHEN ${clear} THEN NULL ELSE coalesce(excluded.encrypted_value,pharmadev_deployment_credentials.encrypted_value) END`;
    } else {
      return "Invalid action.";
    }
  } catch {
    return "Could not save the change. Check the deployment configuration and try again.";
  }
  revalidatePath("/superAdmin");
  return null;
}
