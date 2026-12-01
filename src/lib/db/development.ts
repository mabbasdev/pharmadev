import "server-only";

import { neon } from "@neondatabase/serverless";

export function isDevelopment() {
  return process.env.NODE_ENV === "development";
}

export function developmentConnection() {
  if (!isDevelopment()) throw new Error("The development database is unavailable.");

  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is missing.");

  return { sql: neon(url), distributor: "primary-distributor" };
}
