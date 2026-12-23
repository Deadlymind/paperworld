"use client";

import { useLocale } from "@/use-locale";
import { modelLabel } from "../tool/copy";

export function ExampleLabel({ name, count }: { name: string; count: number }) {
  useLocale();
  return <span translate="no">{modelLabel(name, count)}</span>;
}
