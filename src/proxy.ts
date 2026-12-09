import { NextResponse, type NextRequest } from "next/server";
import { featureState, routeFeatureFor } from "@/lib/features/definitions";
import { readProjectSettings } from "@/lib/features/settings";

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const feature = routeFeatureFor(path);
  if (!feature) return NextResponse.next();

  const project = await readProjectSettings().catch(() => undefined);
  if (project === undefined) {
    return new NextResponse("Feature access is temporarily unavailable. Please contact your administrator.", {
      status: 503, headers: { "Cache-Control": "no-store" },
    });
  }
  const state = featureState(feature.key, project?.policies ?? {});
  if (state === "available") return NextResponse.next();

  if (state === "hidden") {
    return new NextResponse("Not found.", { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new NextResponse("Please contact your administrator for access.", {
      status: 403, headers: { "Cache-Control": "no-store" },
    });
  }

  const destination = new URL("/feature-access", request.url);
  destination.searchParams.set("feature", feature.key);
  const response = NextResponse.rewrite(destination);
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export const config = {
  matcher: [
    "/delivery/:path*", "/inventory/:path*", "/sales/:path*", "/purchases/:path*", "/customers/:path*",
    "/prescriptions/:path*", "/finance/:path*", "/reports/:path*", "/staff/:path*",
    "/notifications/:path*", "/settings/:path*", "/help/:path*", "/auth",
    "/profile/:path*", "/login", "/register", "/forgot-password", "/reset-password",
  ],
};
