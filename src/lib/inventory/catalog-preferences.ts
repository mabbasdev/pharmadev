import "server-only";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { developmentConnection } from "@/lib/db/development";
import { defaultHiddenColumns, defaultStockHiddenColumns, isCatalogColumnKey, type CatalogColumnKey, type CatalogView } from "./catalog-columns";

const profileCookies = { medicines: "pharmadev-catalog-profile", stock: "pharmadev-stock-profile" };
const profilePattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function validProfile(value: string | undefined) {
  return value && profilePattern.test(value) ? value : undefined;
}

export async function readCatalogColumns(view: CatalogView = "medicines"): Promise<CatalogColumnKey[]> {
  const defaults = view === "stock" ? defaultStockHiddenColumns : defaultHiddenColumns;
  const profile = validProfile((await cookies()).get(profileCookies[view])?.value);
  if (!profile) return defaults;

  const { sql, distributor } = developmentConnection();
  const rows = await sql`
    SELECT p.hidden_columns::text AS hidden_columns
    FROM medicine_catalog_preferences p
    JOIN distributors d ON d.id = p.distributor_id
    WHERE d.code = ${distributor} AND p.profile_id = ${profile}
  `;
  if (!rows.length) return defaults;

  const hidden: unknown = JSON.parse(rows[0].hidden_columns);
  return Array.isArray(hidden) ? hidden.filter(isCatalogColumnKey) : defaults;
}

export async function writeCatalogColumns(hiddenColumns: CatalogColumnKey[], view: CatalogView) {
  const profileCookie = profileCookies[view];
  const cookieStore = await cookies();
  const existingProfile = validProfile(cookieStore.get(profileCookie)?.value);
  const profile = existingProfile ?? randomUUID();
  const { sql, distributor } = developmentConnection();

  const rows = await sql`
    INSERT INTO medicine_catalog_preferences (distributor_id, profile_id, hidden_columns)
    SELECT id, ${profile}::uuid, ${JSON.stringify(hiddenColumns)}::jsonb
    FROM distributors WHERE code = ${distributor}
    ON CONFLICT (distributor_id, profile_id) DO UPDATE
    SET hidden_columns = EXCLUDED.hidden_columns, updated_at = now()
    RETURNING profile_id
  `;
  if (!rows.length) throw new Error("Development distributor not found.");

  if (!existingProfile) {
    cookieStore.set(profileCookie, profile, {
      httpOnly: true,
      sameSite: "lax",
      path: `/inventory/${view}`,
      maxAge: 60 * 60 * 24 * 365,
    });
  }
}
