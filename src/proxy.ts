import { NextResponse, type NextRequest } from "next/server";
import { featureState, routeFeatureFor } from "@/lib/features/definitions";
import { readProjectSettings } from "@/lib/features/settings";
import { activationSecret, clientSuspended, hasAdminGate, readAccess } from "@/lib/auth/access";

const privateHeaders = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

function lostPage() {
  const devKey = process.env.NODE_ENV === "development" ? activationSecret() : "";
  return new NextResponse(`<!doctype html><html lang="en"><meta charset="utf-8"><title>Page not found</title>
    <meta name="robots" content="noindex"><main style="max-width:34rem;margin:15vh auto;padding:1rem;font:1rem system-ui">
    <h1>404 · Page not found</h1><p>The page you’re looking for is unavailable.</p><a href="/">Go home</a>
    ${devKey ? `<p><a href="/access/activate#${devKey}">Open admin sign-in (development)</a></p>` : ""}</main></html>`,
    { status: 404, headers: { ...privateHeaders, "Content-Type": "text/html; charset=utf-8" } });
}

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (/^\/superadmin(?:\/|$)/i.test(path)) {
    if (path !== "/superAdmin" && !path.startsWith("/superAdmin/")) return lostPage();
    return hasAdminGate(request.headers) ? NextResponse.next({ headers: privateHeaders }) : lostPage();
  }
  if (/^\/(?:documents|shared|statement)\//.test(path)) {
    if (await clientSuspended().catch(() => true)) return lostPage();
    return NextResponse.next({ headers: privateHeaders });
  }
  if (path === "/login" || path === "/access/activate" || path.startsWith("/api/auth/") || path === "/api/expiry-email") {
    return NextResponse.next({ headers: privateHeaders });
  }
  if (["/auth", "/register", "/forgot-password", "/reset-password"].includes(path)) return lostPage();

  const access = await readAccess(request.headers).catch(() => undefined);
  if (access === undefined) return new NextResponse("Access is temporarily unavailable.", { status: 503, headers: privateHeaders });
  if (access?.role !== "staff" || access.revoked || access.suspended || !access.browserOk) {
    if (path.startsWith("/api/") || !["GET", "HEAD"].includes(request.method)) {
      return new NextResponse(null, { status: access ? 403 : 401, headers: privateHeaders });
    }
    const login = new URL("/login", request.url);
    if (access?.role === "staff") login.searchParams.set("denied", "1");
    return NextResponse.redirect(login, { headers: privateHeaders });
  }

  const feature = routeFeatureFor(path);
  if (!feature) return NextResponse.next({ headers: privateHeaders });
  const project = await readProjectSettings().catch(() => undefined);
  if (project === undefined) return new NextResponse("Feature access is temporarily unavailable.", { status: 503, headers: privateHeaders });
  const state = featureState(feature.key, project?.policies ?? {});
  if (state === "available") return NextResponse.next({ headers: privateHeaders });

  if (state === "hidden") return lostPage();
  if (!["GET", "HEAD"].includes(request.method)) {
    return new NextResponse("Please contact your administrator for access.", { status: 403, headers: privateHeaders });
  }
  const destination = new URL("/feature-access", request.url);
  destination.searchParams.set("feature", feature.key);
  return NextResponse.rewrite(destination, { headers: privateHeaders });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|img/|favicon\\.ico|manifest\\.json|file\\.svg|globe\\.svg|next\\.svg|vercel\\.svg|window\\.svg).*)"],
};
