import "server-only";
import { neon } from "@neondatabase/serverless";

export function isDevelopment() {
  return process.env.NODE_ENV === "development";
}

export function workspaceConfigured() {
  return Boolean(process.env.DATABASE_URL);
}

export function developmentConnection() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is missing.");
  return { sql: neon(url), distributor: process.env.PHARMADEV_DISTRIBUTOR_CODE?.trim() || "primary-distributor" };
}
