import type { Metadata, Viewport } from "next";
import { Gabarito } from "next/font/google";
import { DesignArrives } from "@/design/arrive";
import { Arrive } from "@/kit/Arrive";
import { product } from "@/site/product";
import { Shell } from "@/site/Shell";
import { LanguageRuntime } from "./language";
import "./globals.css";

const gabarito = Gabarito({ subsets: ["latin", "latin-ext"], display: "swap", variable: "--font-gabarito" });

const title = `${product.name} — ${product.headline}`;
const card = { url: "/social/en.png", width: 1200, height: 630, alt: product.headline };

export const metadata: Metadata = {
  metadataBase: new URL(product.url),
  title,
  description: product.description,
  alternates: { canonical: "/" },
  icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml", sizes: "any" }], apple: "/icons/apple.png" },
  openGraph: { title, description: product.description, url: "/", type: "website", siteName: product.name, images: [card] },
  twitter: { card: "summary_large_image", title, description: product.description, images: [card] },
};
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#bee1f4" },
    { media: "(prefers-color-scheme: dark)", color: "#13263b" },
  ],
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={gabarito.variable} suppressHydrationWarning>
      <head>
        <DesignArrives here="new" />
      </head>
      <body>
        <Arrive />
        <Shell>{children}</Shell>
        <LanguageRuntime />
      </body>
    </html>
  );
}
