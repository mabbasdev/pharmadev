import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

function key() {
  const hex = process.env.PHARMADEV_CREDENTIALS_KEY ?? "";
  if (!/^[a-f0-9]{64}$/i.test(hex)) throw new Error("Set PHARMADEV_CREDENTIALS_KEY to 32 random bytes in hex.");
  return Buffer.from(hex, "hex");
}

export function encryptCredential(service: string, value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(service));
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((value) => value.toString("base64url")).join(".");
}

export function decryptCredential(service: string, value: string) {
  const [iv, tag, data] = value.split(".").map((part) => Buffer.from(part, "base64url"));
  const decipher = createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAAD(Buffer.from(service));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}
