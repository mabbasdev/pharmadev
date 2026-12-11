import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { developmentConnection } from "@/lib/db/development";
import { adminEmail, authOrigin, getAuth } from "./config";

export const browserCookie = "pharmadev-browser";
export const adminGateCookie = "pharmadev-admin-gate";
export const pendingGateLifetime = 10 * 60;
export const signedInGateLifetime = 8 * 60 * 60;

export function cookieValue(source: Headers, name: string) {
  return source.get("cookie")?.split(/;\s*/).find((part) => part.startsWith(name + "="))?.slice(name.length + 1);
}

export function privateCookie(maxAge: number) {
  return { httpOnly: true, sameSite: "lax" as const, path: "/", maxAge, secure: authOrigin().startsWith("https:") };
}

export function fingerprint(value: string | undefined) {
  return value && /^[a-f0-9-]{36}$/i.test(value) ? createHash("sha256").update(value).digest("hex") : "";
}

export function activationSecret() {
  const key = process.env.PHARMADEV_ADMIN_ACTIVATION_KEY?.trim();
  return key && /^[a-zA-Z0-9_-]{32,128}$/.test(key) ? key : "";
}

export function secretMatches(value: string, expected: string) {
  return !!expected && timingSafeEqual(createHash("sha256").update(value).digest(), createHash("sha256").update(expected).digest());
}

function gateSignature(payload: string) {
  return createHmac("sha256", activationSecret()).update("pharmadev-admin:v2:" + payload).digest("hex");
}

export function adminGateValue(lifetime: number, session = "pending") {
  const payload = `${Math.floor(Date.now() / 1000) + lifetime}.${session}`;
  return `${payload}.${gateSignature(payload)}`;
}

export function readAdminGate(source: Headers) {
  if (!activationSecret()) return null;
  const parts = (cookieValue(source, adminGateCookie) ?? "").split(".");
  const [expiry, session, signature] = parts;
  if (parts.length !== 3 || !/^\d{10}$/.test(expiry) || Number(expiry) <= Date.now() / 1000 ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(session) ||
    !secretMatches(signature, gateSignature(`${expiry}.${session}`))) return null;
  return session;
}

export async function readAccess(source: Headers) {
  // A missing cookie cannot represent an authenticated request. Avoid connecting to Neon for it.
  if (!/(?:^|;\s*)(?:__Secure-)?better-auth\.session_token=/.test(source.get("cookie") ?? "")) return null;
  const identity = await getAuth().api.getSession({ headers: source });
  if (!identity) return null;

  const { sql } = developmentConnection();
  const [row] = await sql`
    SELECT a.role,a.revoked_at IS NOT NULL AS revoked,a.reason AS account_reason,
      s.suspended,s.reason AS client_reason,seller.user_id IS NOT NULL AS seller,
      seller.archived_at IS NOT NULL AS seller_archived,
      coalesce(b.revoked_at IS NULL AND b.fingerprint=${fingerprint(cookieValue(source, browserCookie))},false) AS browser_ok
    FROM pharmadev_access_account a CROSS JOIN pharmadev_client_access s
    LEFT JOIN pharmadev_sellers seller ON seller.user_id=a.user_id
    LEFT JOIN pharmadev_browser_session binding ON binding.session_id=${identity.session.id}
    LEFT JOIN pharmadev_access_browser b ON b.fingerprint=binding.fingerprint
    WHERE a.user_id=${identity.user.id} AND s.singleton`;
  if (!row) return null;
  return {
    user: identity.user,
    sessionId: identity.session.id,
    role: row.role as "admin" | "staff",
    seller: Boolean(row.seller),
    revoked: Boolean(row.revoked || row.seller_archived),
    suspended: Boolean(row.suspended),
    browserOk: Boolean(row.browser_ok),
    accountReason: String(row.account_reason),
    clientReason: String(row.client_reason),
  };
}

export const currentAccess = cache(async () => readAccess(await headers()));

export function isStaff(access: Awaited<ReturnType<typeof readAccess>>) {
  return access?.role === "staff" && !access.revoked && !access.suspended && access.browserOk;
}

export async function requireWorkspace() {
  const access = await currentAccess();
  if (!access || !isStaff(access)) redirect("/login");
  return access;
}

export async function requireStaff() {
  const access = await requireWorkspace();
  if (access.seller) notFound();
  return access.user;
}

export async function sellerScope() {
  const access = await currentAccess();
  if (access?.seller && !isStaff(access)) notFound();
  return access?.seller ? access.user.id : null;
}

export function isAdmin(access: Awaited<ReturnType<typeof readAccess>>, gate: string | null) {
  return access?.role === "admin" && !access.revoked && access.user.email === adminEmail() && access.sessionId === gate;
}

export async function currentAdmin() {
  const gate = readAdminGate(await headers());
  if (!gate || gate === "pending") return null;
  const access = await currentAccess();
  return access && isAdmin(access, gate) ? access.user : null;
}

export async function requireAdmin() {
  const admin = await currentAdmin();
  if (!admin) notFound();
  return admin;
}

export async function clientSuspended() {
  const { sql } = developmentConnection();
  const [settings] = await sql`SELECT suspended FROM pharmadev_client_access WHERE singleton`;
  return settings?.suspended !== false;
}
