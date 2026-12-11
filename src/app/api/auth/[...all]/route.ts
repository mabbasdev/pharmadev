import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { adminEmail, authOrigin, getAuth } from "@/lib/auth/config";
import {
  activationSecret, adminGateCookie, adminGateValue, browserCookie, cookieValue, fingerprint,
  isAdmin, pendingGateLifetime, privateCookie, readAccess, readAdminGate, secretMatches, signedInGateLifetime,
} from "@/lib/auth/access";
import { developmentConnection } from "@/lib/db/development";

const noStore = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };
const reply = (message: string, status: number) => NextResponse.json({ message }, { status, headers: noStore });

function copyCookies(from: Response, to: NextResponse) {
  for (const value of from.headers.getSetCookie()) to.headers.append("Set-Cookie", value);
  return to;
}

export async function POST(request: Request, { params }: { params: Promise<{ all: string[] }> }) {
  const path = (await params).all.join("/");
  const known = ["activate", "sign-in/email", "sign-out", "request-password-reset", "reset-password"];
  if (!known.includes(path)) return reply("Not found.", 404);

  try {
    if (request.headers.get("origin") !== authOrigin()) return reply("Request rejected.", 403);
    const data = await request.clone().json().catch(() => null);
    if (!data || typeof data !== "object") return reply("Invalid request.", 400);

    if (path === "activate") {
      if (typeof data.key !== "string" || data.key.length > 128 || !secretMatches(data.key, activationSecret())) {
        return reply("Not found.", 404);
      }
      const response = reply("Continue to sign in.", 200);
      response.cookies.set(adminGateCookie, adminGateValue(pendingGateLifetime), privateCookie(pendingGateLifetime));
      return response;
    }

    const admin = data.admin === true;
    const gate = readAdminGate(request.headers);
    if (admin && path !== "sign-out" && gate !== "pending" &&
      (!gate || !isAdmin(await readAccess(request.headers), gate))) return reply("Not found.", 404);
    if (path === "request-password-reset" || path === "reset-password") {
      if (!admin) return reply("Not found.", 404);
      if (path === "request-password-reset" && String(data.email).trim().toLowerCase() !== adminEmail()) {
        return reply("If the address matches, a reset link will arrive by email.", 200);
      }
      const result = await getAuth().handler(request);
      if (result.status === 429) return reply("Too many attempts. Try again later.", 429);
      if (!result.ok) return reply(path === "reset-password"
        ? "This reset link is invalid or expired, or the password is too short."
        : "Recovery is temporarily unavailable.", result.status >= 500 ? 503 : 400);
      const response = reply(path === "reset-password" ? "Password updated. You can now sign in."
        : "If the address matches, a reset link will arrive by email.", 200);
      if (path === "reset-password") {
        response.cookies.set(adminGateCookie, adminGateValue(pendingGateLifetime), privateCookie(pendingGateLifetime));
      }
      return response;
    }

    if (path === "sign-out") {
      const result = await getAuth().handler(request);
      const response = reply(result.ok ? "Signed out." : "Could not sign out. Try again.", result.ok ? 200 : 503);
      response.cookies.set(adminGateCookie, "", privateCookie(0));
      return copyCookies(result, response);
    }

    if (typeof data.email !== "string" || typeof data.password !== "string" ||
        data.email.length > 160 || data.password.length > 128 ||
        (data.email.trim().toLowerCase() === adminEmail()) !== admin) {
      return reply("Email or password is incorrect.", 401);
    }

    // Use Better Auth's HTTP handler so its database-backed rate limiter applies.
    const result = await getAuth().handler(request);
    if (result.status === 429) return reply("Too many attempts. Try again later.", 429);
    if (!result.ok) return reply(result.status >= 500 ? "Sign-in is temporarily unavailable." :
      "Email or password is incorrect.", result.status >= 500 ? 503 : 401);
    const signedIn = await result.json() as { token?: string };
    const { sql } = developmentConnection();
    const [session] = await sql`
      SELECT s.id,a.role,coalesce(a.revoked_at,seller.archived_at) AS revoked_at,a.reason,settings.reason AS client_reason
      FROM pharmadev_auth_session s JOIN pharmadev_access_account a ON a.user_id=s."userId"
      LEFT JOIN pharmadev_sellers seller ON seller.user_id=a.user_id
      CROSS JOIN pharmadev_client_access settings WHERE s.token=${signedIn.token ?? ""} AND settings.singleton`;
    if (!session || session.role !== (admin ? "admin" : "staff") || session.revoked_at) {
      await sql`DELETE FROM pharmadev_auth_session WHERE token=${signedIn.token ?? ""}`;
      return reply(!admin && session?.revoked_at ? session.reason || "Your account access was revoked." : "Email or password is incorrect.", 403);
    }

    const response = reply("Signed in.", 200);
    if (admin) {
      response.cookies.set(adminGateCookie, adminGateValue(signedInGateLifetime, session.id), privateCookie(signedInGateLifetime));
    } else {
      const current = cookieValue(request.headers, browserCookie);
      const browser = current && fingerprint(current) ? current : randomUUID();
      const [binding] = await sql`SELECT pharmadev_bind_browser(${session.id},${fingerprint(browser)},${request.headers.get("user-agent") ?? "Browser"}) AS state`;
      if (binding?.state !== "ok") {
        await sql`DELETE FROM pharmadev_auth_session WHERE id=${session.id}`;
        const message = binding?.state === "suspended" ? session.client_reason || "Workspace access is suspended."
          : binding?.state === "device-limit" ? "All browser slots are in use. Ask your administrator to release a slot."
          : binding?.state === "browser-revoked" ? "Access from this browser has been revoked."
          : "Access is currently unavailable.";
        return reply(message, 403);
      }
      response.cookies.set(browserCookie, browser, privateCookie(365 * 24 * 60 * 60));
    }
    return copyCookies(result, response);
  } catch {
    return reply("Authentication is temporarily unavailable.", 503);
  }
}

export function GET() {
  return reply("Not found.", 404);
}
