import "server-only";

import { randomUUID } from "node:crypto";
import { developmentConnection } from "@/lib/db/development";

export const maxImageBytes = 4 * 1024 * 1024;

export class ImageUploadError extends Error {}

export function imageKitConfigured() {
  return Boolean(process.env.IMAGEKIT_PRIVATE_KEY?.trim());
}

function authorization() {
  const key = process.env.IMAGEKIT_PRIVATE_KEY?.trim();
  if (!key) throw new ImageUploadError("Set IMAGEKIT_PRIVATE_KEY in .env.local to upload images.");
  return `Basic ${Buffer.from(`${key}:`).toString("base64")}`;
}

export async function currentDistributorId() {
  const { sql, distributor } = developmentConnection();
  const [row] = await sql`SELECT id FROM distributors WHERE code = ${distributor}`;
  if (!row) throw new Error("Development distributor not found.");
  return row.id as string;
}

export async function validateImage(file: File) {
  if (!file.size || file.size > maxImageBytes) throw new ImageUploadError("Each image must be 4 MB or smaller.");
  const header = Buffer.from(await file.slice(0, 12).arrayBuffer());
  if (file.type === "image/jpeg" && header.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return "jpg";
  if (file.type === "image/png" && header.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "png";
  if (file.type === "image/webp" && header.toString("ascii", 0, 4) === "RIFF" && header.toString("ascii", 8, 12) === "WEBP") return "webp";
  throw new ImageUploadError("Choose a JPEG, PNG, or WebP image.");
}

export async function uploadImage(file: File, extension: string, folder: string) {
  const body = new FormData();
  body.set("file", file, `image.${extension}`);
  body.set("fileName", `${randomUUID()}.${extension}`);
  body.set("folder", folder);

  try {
    const response = await fetch("https://upload.imagekit.io/api/v1/files/upload", {
      method: "POST", headers: { Authorization: authorization() }, body, signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error("Upload rejected.");
    const result = await response.json();
    if (typeof result.fileId !== "string" || typeof result.url !== "string" || new URL(result.url).protocol !== "https:") {
      throw new Error("Invalid upload response.");
    }
    return { fileId: result.fileId as string, url: result.url as string };
  } catch (error) {
    if (error instanceof ImageUploadError) throw error;
    throw new ImageUploadError("ImageKit could not upload the image. Check the key or try again.");
  }
}

export async function discardUploads(fileIds: string[]) {
  await Promise.allSettled(fileIds.map((fileId) => fetch(
    `https://api.imagekit.io/v1/files/${encodeURIComponent(fileId)}`,
    { method: "DELETE", headers: { Authorization: authorization() }, signal: AbortSignal.timeout(8_000) },
  )));
}
