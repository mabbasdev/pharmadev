import { businessZone, localDay } from "../business-period";
import type { WorkspaceNotice } from "./notifications";

const entities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, character => entities[character]);
}

function publicOrigin(value?: string) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.origin : null;
  } catch {
    return null;
  }
}

export function renderAlertDigest({
  workspace, now = new Date(), notices, test,
}: { workspace: string; now?: Date; notices: WorkspaceNotice[]; test: boolean }) {
  const configuredBrand = process.env.ALERT_EMAIL_BRAND_NAME?.trim();
  const brand = configuredBrand && configuredBrand !== "ALERT_EMAIL_BRAND_NAME" ? configuredBrand : "PharmaDev";
  const configuredAccent = process.env.ALERT_EMAIL_ACCENT?.trim();
  const accent = configuredAccent && /^#[\da-f]{6}$/i.test(configuredAccent) ? configuredAccent : "#a1d92a";
  const subjectPrefix = (process.env.ALERT_EMAIL_SUBJECT?.trim() || "PharmaDev inventory alerts").replace(/[\r\n]+/g, " ");
  const origin = publicOrigin(process.env.APP_PUBLIC_URL);
  const subject = `${test ? "[Test] " : ""}${subjectPrefix} · ${localDay(now)}`;
  const day = new Intl.DateTimeFormat("en-GB", {timeZone:businessZone, day:"2-digit", month:"short", year:"numeric"}).format(now);
  const time = new Intl.DateTimeFormat("en-US", {timeZone:businessZone, hour:"numeric", minute:"2-digit", hour12:true}).format(now);
  const timestamp = `${day} · PKT · ${time}`;
  const stock = notices.filter(n => n.kind === "stock");
  const expiry = notices.filter(n => n.kind === "expiry");
  const counts = [
    {label:"out of stock", count:stock.filter(n => n.tone==="critical").length, color:"#8e101b", bg:"#fbe0e2"},
    {label:"low stock", count:stock.filter(n => n.tone!=="critical").length, color:"#824700", bg:"#fff0cf"},
  ].filter(item => item.count);
  const orderedStock = [...stock.filter(n => n.tone==="critical"), ...stock.filter(n => n.tone!=="critical")];
  const empty = "There are no active inventory alerts right now.";
  const warehouse = (n: WorkspaceNotice) => n.warehouses?.join(", ") || "No warehouse recorded";
  function link(path: string) {
    if (!origin || !path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return undefined;
    return origin + path;
  }

  const text = [
    brand, workspace, subject, timestamp,
    ...counts.map(item => `${item.count} ${item.label}`),
    ...(notices.length ? [...orderedStock,...expiry].map(n => `- ${n.title} · ${warehouse(n)} · ${n.message}${link(n.href) ? ` (${link(n.href)})` : ""}`) : [empty]),
    "Sent by PharmaDev Inventory Management",
  ].filter(Boolean).join("\n");

  function table(rows: WorkspaceNotice[], status: string) {
    if (!rows.length) return "";
    return `<table width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #d6ddda;border-radius:7px;margin-top:16px;text-align:left;">
      <tr style="background:#ebefed;color:#103223;">
        <th scope="col" width="39%" style="padding:10px 12px;">Medicine</th>
        <th scope="col" style="padding:10px 12px;">${status}</th>
      </tr>
      ${rows.map(n => {
        const url = link(n.href);
        const title = escapeHtml(n.title);
        return `<tr><td style="padding:8px 12px;border-top:1px solid #e1e7df;color:#103223;">
          <strong>${url ? `<a style="color:#103223;" href="${escapeHtml(url)}">${title}</a>` : title}</strong>
          <div style="margin-top:3px;font-size:12px;color:#4a5851;">${escapeHtml(warehouse(n))}</div>
        </td><td style="padding:8px 12px;border-top:1px solid #e1e7df;color:${n.tone==="critical"?"#8e101b":"#824700"};">${escapeHtml(n.message)}</td></tr>`;
      }).join("")}
    </table>`;
  }

  const html = `<!doctype html><html lang="en"><body style="margin:0;background:#e9efe9;font-family:Arial,sans-serif;color:#18251d;font-size:14px;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#e9efe9"><tr><td align="center" style="padding:16px 10px;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border:1px solid #d6ddda;">
      <tr><td style="padding:16px 22px;background:#0e2e21;color:white;border-top:5px solid ${accent};">
        <div style="font-size:16px;font-weight:bold;">${escapeHtml(brand)}</div>
        <h1 style="font-size:25px;margin:8px 0 4px;">Inventory alerts</h1>
        <div style="font-size:14px;">${escapeHtml(timestamp)}${test ? " · Test email" : ""}</div>
      </td></tr>
      <tr><td style="padding:16px 18px;">
        ${counts.map(item => `<span style="display:inline-block;margin:0 8px 4px 0;padding:6px 10px;border-radius:5px;font-weight:bold;background:${item.bg};color:${item.color};">${item.count} ${item.label}</span>`).join("")}
        ${table(orderedStock,"Stock status")}${table(expiry,"Expiry status")}
        ${notices.length ? "" : `<p style="margin:0;">${empty}</p>`}
      </td></tr>
      <tr><td style="padding:12px 18px;background:#f2f5f3;color:#44544a;font-size:12px;">Sent by PharmaDev Inventory Management</td></tr>
    </table></td></tr></table>
  </body></html>`;
  return { subject, text, html };
}
