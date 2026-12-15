import { sellerRoute } from "@/lib/auth/seller-routes";
import { NextResponse, type NextRequest } from "next/server";
import { featureState, routeFeatureFor, unreleasedWorkspacePath } from "@/lib/features/definitions";
import { readProjectSettings } from "@/lib/features/settings";
import { missingPageMarkup } from "@/lib/ui/missing-page";
import { activationSecret, clientSuspended, isAdmin, isStaff, readAccess, readAdminGate } from "@/lib/auth/access";

const privateHeaders = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

function lostPage(request: NextRequest, showAdminHint = false) {
  if (!["GET", "HEAD"].includes(request.method)) return new NextResponse(null, { status: 404, headers: privateHeaders });
  const key = showAdminHint && process.env.NODE_ENV === "development" ? activationSecret() : "";
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex"><title>Page Not Found | PharmaDev</title>
    <style>body{margin:0}</style></head><body>${missingPageMarkup(key)}</body></html>`;
  return new NextResponse(request.method === "HEAD" ? null : html, {
    status: 404, headers: { ...privateHeaders, "Content-Type": "text/html; charset=utf-8" },
  });
}

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (path === "/" && ["GET", "HEAD"].includes(request.method)) return NextResponse.next();
  if (path === "/api/contact" && request.method === "POST") return NextResponse.next({ headers: privateHeaders });
  if (/^\/superadmin(?:\/|$)/i.test(path)) {
    const gate = readAdminGate(request.headers);
    if (path === "/superAdmin" && gate === "pending") return NextResponse.next({ headers: privateHeaders });
    if ((path === "/superAdmin" || path.startsWith("/superAdmin/")) && gate && gate !== "pending") {
      const access = await readAccess(request.headers).catch(() => null);
      if (isAdmin(access, gate)) return NextResponse.next({ headers: privateHeaders });
    }
    return lostPage(request, path === "/superAdmin");
  }
  if (path === "/access/missing") return lostPage(request);
  if (/^\/(?:documents|shared|statement)\//.test(path)) {
    if (await clientSuspended().catch(() => true)) return lostPage(request);
    return NextResponse.next({ headers: privateHeaders });
  }
  if (path === "/access/activate" || path.startsWith("/api/auth/") || path === "/api/expiry-email" || path === "/api/offline/checkout") {
    return NextResponse.next({ headers: privateHeaders });
  }
  if (["/auth", "/register", "/forgot-password", "/reset-password"].includes(path)) return lostPage(request);

  const access = await readAccess(request.headers).catch(() => undefined);
  if (access === undefined) return new NextResponse("Access is temporarily unavailable.", { status: 503, headers: privateHeaders });
  if (path === "/login") {
    if (isStaff(access)) return NextResponse.redirect(new URL("/dashboard", request.url), { headers: privateHeaders });
    return NextResponse.next({ headers: privateHeaders });
  }
  if (!isStaff(access)) {
    if (path.startsWith("/api/") || !["GET", "HEAD"].includes(request.method)) {
      return new NextResponse(null, { status: access ? 403 : 401, headers: privateHeaders });
    }
    const login = new URL("/login", request.url);
    if (access?.role === "staff") login.searchParams.set("denied", "1");
    return NextResponse.redirect(login, { headers: privateHeaders });
  }

  if (unreleasedWorkspacePath(path) || (access?.seller && !sellerRoute(path))) return lostPage(request);

  const feature = routeFeatureFor(path);
  if (!feature) return NextResponse.next({ headers: privateHeaders });
  const project = await readProjectSettings().catch(() => undefined);
  if (project === undefined) return new NextResponse("Feature access is temporarily unavailable.", { status: 503, headers: privateHeaders });
  const state = featureState(feature.key, project?.policies ?? {});
  if (state === "available") return NextResponse.next({ headers: privateHeaders });

  if (state === "hidden") return lostPage(request);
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
