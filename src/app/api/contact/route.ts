import { type NextRequest, NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { z } from "zod";
import { alertMailSettings } from "@/lib/inventory/alert-mail";

export const runtime = "nodejs";

const maxBytes = 8192;
const windowMs = 10 * 60 * 1000;
const throttle = new Map<string, { count: number; until: number }>();
const requestSchema = z.object({
  name: z.string().trim().min(2).max(100),
  company: z.string().trim().min(2).max(120),
  email: z.string().trim().max(160).pipe(z.email()),
  phone: z.string().trim().max(32),
  interest: z.enum(["demo", "installation", "both"]),
  message: z.string().trim().max(1500),
  website: z.string().max(255),
});
const interests = { demo: "Product demo", installation: "Installation", both: "Demo and installation" };
const accepted = "Thank you. We received your request and will get back to you.";
const unavailable = "The request form is temporarily unavailable. Please try again later.";

function response(message: string, status: number, extra: HeadersInit = {}) {
  return NextResponse.json({ message }, { status, headers: { "Cache-Control": "no-store", ...extra } });
}

async function readRequest(request: NextRequest): Promise<unknown> {
  if (Number(request.headers.get("content-length")) > maxBytes) throw new RangeError();
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let body = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel();
        throw new RangeError();
      }
      body += decoder.decode(value, { stream: true });
    }
    return JSON.parse(body + decoder.decode());
  } finally {
    reader.releaseLock();
  }
}

export async function POST(request: NextRequest) {
  // Next can normalize its internal URL to localhost behind the HTTP listener.
  const protocol = process.env.VERCEL === "1" ? "https:" : request.nextUrl.protocol;
  const host = request.headers.get("host");
  if (!host || request.headers.get("origin") !== `${protocol}//${host}`)
    return response("Open the PharmaDev landing page to send your request.", 403);
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return response("Use the contact form to send your request.", 415);

  let raw: unknown;
  try {
    raw = await readRequest(request);
  } catch (error) {
    return error instanceof RangeError ? response("Your request is too long.", 413) : response("Could not read your request.", 400);
  }
  const parsed = requestSchema.safeParse(raw);
  if (!parsed.success) return response("Check your contact details and select a request type.", 400);
  const { name, company, email, phone, interest, message, website } = parsed.data;
  if (website) return response(accepted, 200);

  const destination = z.email().safeParse(process.env.PHARMADEV_CONTACT_TO?.trim());
  const mail = alertMailSettings();
  if (!destination.success || !mail?.sender) return response(unavailable, 503);

  const now = Date.now();
  // The host can enforce a project-wide rule. This cap only covers one running instance.
  for (const [key, entry] of throttle) if (entry.until <= now) throttle.delete(key);
  const ip = process.env.VERCEL === "1" ? request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() : undefined;
  const key = ip ? `ip:${ip}` : `email:${email.toLowerCase()}`;
  const previous = throttle.get(key);
  if ((previous?.count ?? 0) >= 5 || (!previous && throttle.size >= 2048))
    return response("Too many requests. Please try again in a few minutes.", 429, { "Retry-After": "600" });
  const entry = previous ?? { count: 0, until: now + windowMs };
  entry.count++;
  throttle.set(key, entry);

  try {
    const transport = typeof mail.options === "string" ? nodemailer.createTransport(mail.options) : nodemailer.createTransport(mail.options);
    const sent = await transport.sendMail({
      from: mail.sender,
      to: destination.data,
      replyTo: email,
      subject: `PharmaDev inquiry — ${interests[interest]}`,
      text: [`Name: ${name}`, `Company: ${company}`, `Email: ${email}`, `Phone: ${phone || "Not provided"}`, `Request: ${interests[interest]}`, "", message].join("\n"),
    });
    if (!sent.accepted.length) return response(unavailable, 503);
    return response(accepted, 200);
  } catch {
    return response(unavailable, 503);
  }
}
