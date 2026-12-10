import "server-only";
import { notFound } from "next/navigation";
import { z } from "zod";
import { workspaceConfigured } from "@/lib/db/development";
import { readProjectSettings } from "@/lib/features/settings";

export async function requireInventoryProject(id?: string) {
  if (!workspaceConfigured() || (id !== undefined && !z.uuid().safeParse(id).success)) notFound();
  const project = await readProjectSettings();
  if (!project) notFound();
  return project;
}

export function pageOffset(page: string | undefined) {
  return Math.max(0, Math.min(100000, Math.floor(Number(page) || 1) - 1)) * 50;
}
