import { plural, t } from "@/i18n";

export function modelLabel(name: string, count: number) {
  return t(name) + " · " + plural(count, "{count} face", "{count} faces");
}

export function instructions(lang: string, ...parts: (string | undefined | false)[]) {
  return parts.filter(Boolean).join(lang === "ja" || lang === "zh" ? "" : " ");
}

export function percentage(lang: string, value: number) {
  return new Intl.NumberFormat(lang, { style: "percent" }).format(value);
}
