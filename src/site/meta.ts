import type { Metadata } from "next";
import { product } from "./product";

const card = { url: "/social/en.png", width: 1200, height: 630, alt: product.headline };

export function pageMetadata(path: string, label: string, description: string): Metadata {
  const title = `${label} · ${product.name}`;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, type: "website", siteName: product.name, images: [card] },
    twitter: { card: "summary_large_image", title, description, images: [card] },
  };
}
