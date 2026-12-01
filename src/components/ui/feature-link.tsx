"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { routeFeatureFor } from "@/lib/features/definitions";
import { useFeatureAccess } from "@/components/providers/ProjectSettings";

export default function FeatureLink(props: ComponentProps<typeof Link>) {
  const access = useFeatureAccess();
  const path = typeof props.href === "string" ? props.href : props.href.pathname;
  if (path && access(path) === "hidden") return null;
  return <Link {...props} prefetch={path && routeFeatureFor(path) ? false : props.prefetch} />;
}
