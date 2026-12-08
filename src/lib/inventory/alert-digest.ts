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
  workspace, date, notices, test,
}: { workspace: string; date: string; notices: WorkspaceNotice[]; test: boolean }) {
  const brand = process.env.ALERT_EMAIL_BRAND_NAME?.trim() || workspace || "PharmaDev";
  const configuredAccent = process.env.ALERT_EMAIL_ACCENT?.trim();
  const accent = configuredAccent && /^#[\da-f]{6}$/i.test(configuredAccent) ? configuredAccent : "#b6df48";
  const subjectPrefix = (process.env.ALERT_EMAIL_SUBJECT?.trim() || "PharmaDev inventory alerts").replace(/[\r\n]+/g, " ");
  const origin = publicOrigin(process.env.APP_PUBLIC_URL);
  const subject = test ? `[Test] ${subjectPrefix} · ${date}` : `${subjectPrefix} · ${date}`;
  const groups = [
    { title: "Expiry alerts", notices: notices.filter(notice => notice.kind === "expiry") },
    { title: "Stock alerts", notices: notices.filter(notice => notice.kind === "stock") },
  ].filter(group => group.notices.length > 0);
  const note = test ? "This is a test of the scheduled email layout." : "Inventory items that need your attention.";
  const empty = "There are no active inventory alerts right now.";

  function link(path: string) {
    if (!origin || !path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return undefined;
    return origin + path;
  }

  const text = [
    brand, subject, note,
    ...(groups.length ? groups.flatMap(group => [
      "", group.title,
      ...group.notices.map(notice => `- ${notice.title} — ${notice.message}${link(notice.href) ? ` ( Open: ${link(notice.href)} )` : ""}`),
    ]) : [empty]),
  ].join("\n");

  const sections = groups.map(group => `<h2 style="font-size:17px;margin:24px 0 8px;">${group.title}</h2>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e1e7df;border-radius:8px;">
      ${group.notices.map(notice => {
        const url = link(notice.href);
        const title = escapeHtml(notice.title);
        return `<tr><td style="padding:13px 16px;border-bottom:1px solid #e1e7df;">
          <span style="font-size:11px;font-weight:bold;color:${notice.tone === "critical" ? "#a12324" : "#785400"};">${notice.tone === "critical" ? "URGENT" : "ATTENTION"}</span>
          <div style="margin-top:4px;font-size:15px;font-weight:bold;">${url ? `<a style="color:#173d2b;" href="${escapeHtml(url)}">${title}</a>` : title}</div>
          <div style="margin-top:3px;color:#44544a;font-size:14px;">${escapeHtml(notice.message)}</div>
        </td></tr>`;
      }).join("")}
    </table>`).join("");

  const html = `<!doctype html><html lang="en"><body style="margin:0;background:#edf1ec;font-family:Arial,sans-serif;color:#18251d;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:24px 12px;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border:1px solid #e1e7df;">
      <tr><td style="padding:24px;background:#142820;color:white;border-top:6px solid ${accent};">
        <div style="font-size:13px;font-weight:bold;">${escapeHtml(brand)}</div>
        <h1 style="font-size:25px;margin:10px 0 0;">Inventory alert digest</h1>
        <div style="margin-top:8px;font-size:13px;color:#d7e3d9;">${escapeHtml(date)} · Pakistan time${test ? " · Test email" : ""}</div>
      </td></tr>
      <tr><td style="padding:22px;"><p style="margin:0;">${note}</p>
        ${sections || `<p style="margin:16px 0 0;">${empty}</p>`}
      </td></tr>
      <tr><td style="padding:16px 22px;background:#f5f7f4;color:#44544a;font-size:12px;">${notices.length} inventory alerts · Sent by PharmaDev Inventory Management</td></tr>
    </table></td></tr></table>
  </body></html>`;
  return { subject, text, html };
}
