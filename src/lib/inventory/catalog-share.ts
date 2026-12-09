import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { catalogViewSchema, type CatalogViewRequest } from "./catalog-view-server";

const lifetime = 7 * 24 * 60 * 60;
function signature(body: string) {
  const secret = process.env.DOCUMENT_SHARE_SECRET;
  return secret ? createHmac("sha256", secret).update(`pharmadev:medicine-catalog:v1:${body}`).digest("base64url") : null;
}

export function catalogShareUrl(view: CatalogViewRequest, now = Math.floor(Date.now() / 1000)) {
  const configured = process.env.APP_PUBLIC_URL;
  if (!configured) return null;
  try {
    const origin = new URL(configured);
    if (!["http:", "https:"].includes(origin.protocol) || origin.username || origin.password) return null;
    const body = Buffer.from(JSON.stringify({ view, expires: now + lifetime })).toString("base64url");
    const token = signature(body);
    return token ? new URL(`/shared/medicines/${body}.${token}`, origin).href : null;
  } catch {
    return null;
  }
}

export function readCatalogShare(token: string, now = Math.floor(Date.now() / 1000)) {
  const match = /^([\w-]{1,2500})\.([\w-]{43})$/.exec(token);
  if (!match) return null;
  const [, body, supplied] = match;
  const expected = signature(body);
  if (!expected || !timingSafeEqual(Buffer.from(expected), Buffer.from(supplied))) return null;

  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (!Number.isSafeInteger(data.expires) || data.expires <= now || data.expires > now + lifetime) return null;
    const parsed = catalogViewSchema.safeParse(data.view);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
