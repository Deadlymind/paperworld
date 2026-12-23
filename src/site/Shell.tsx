"use client";
import { Menu, Moon, Sun, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { ThemeProvider, useTheme } from "next-themes";
import { type ReactNode, useEffect, useRef } from "react";
import { LanguageMenu } from "@/app/language";
import { DesignSwitch } from "@/design/DesignSwitch";
import { Kit, LoadoutButton } from "@/kit";
import { pages, product } from "./product";
import "./shell.css";

const LoadoutPage = "https://deadlymind.com/en/loadout";

function ThemeButton() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <button type="button" className="tool-button theme-button" aria-label="Toggle theme" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
      <Sun size={20} strokeWidth={2} aria-hidden="true" />
      <Moon size={20} strokeWidth={2} aria-hidden="true" />
    </button>
  );
}

function PageLinks({ route }: { route: string }) {
  return pages.map(({ href, title }) => (
    <a key={href} href={href} aria-current={route === href ? "page" : undefined}>
      {title}
    </a>
  ));
}

function Header({ route }: { route: string }) {
  const menu = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  // Turned to a wide screen, the menu would lie over a header that has everything. How wide depends on the language.
  useEffect(() => {
    const close = () => {
      if (!opener.current?.offsetParent) menu.current?.close();
    };
    window.addEventListener("resize", close);
    return () => window.removeEventListener("resize", close);
  }, []);
  return (
    <header className="top">
      <a href="/" className="brand" translate="no" aria-current={route === "/" ? "page" : undefined}>
        {/* Not /icon.svg: under that address the browser keeps the icon of the classic design. */}
        <img src="/kit/icons/paperworld.svg" alt="" width={36} height={36} />
        {product.name}
      </a>
      <nav className="top-pages" aria-label="Pages">
        <PageLinks route={route} />
      </nav>
      <div className="top-tools">
        <DesignSwitch here="new" />
        <LanguageMenu />
        <ThemeButton />
        <button ref={opener} type="button" className="tool-button menu-button" aria-label="Menu" aria-haspopup="dialog" onClick={() => menu.current?.showModal()}>
          <Menu size={22} strokeWidth={2} aria-hidden="true" />
        </button>
        <LoadoutButton />
      </div>
      <dialog
        ref={menu}
        className="menu-sheet"
        aria-label="Menu"
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        <button type="button" className="tool-button" aria-label="Close" onClick={() => menu.current?.close()}>
          <X size={22} strokeWidth={2} aria-hidden="true" />
        </button>
        <nav aria-label="Pages">
          <a href="/" aria-current={route === "/" ? "page" : undefined}>
            Home
          </a>
          <PageLinks route={route} />
        </nav>
        <DesignSwitch here="new" row className="menu-design" />
      </dialog>
    </header>
  );
}

function Footer() {
  return (
    <footer className="foot">
      <p>Files stay on your device</p>
      <nav aria-label="More">
        <a href="/privacy/">Privacy</a>
        <a href="/faq/">FAQ</a>
        <a href={product.source} target="_blank" rel="noreferrer">
          Source on GitHub
        </a>
        <a href={LoadoutPage} target="_blank" rel="noreferrer" translate="no">
          Loadout
        </a>
      </nav>
    </footer>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const route = usePathname().replace(/\/?$/, "/");
  const working = route === "/editor/";
  return (
    <ThemeProvider attribute="class" defaultTheme="system" disableTransitionOnChange>
      <div className={working ? "site site-workshop" : "site"}>
        <a href="#main" className="skip">
          Skip to content
        </a>
        <Header route={route} />
        <main id="main" tabIndex={-1}>
          {children}
        </main>
        <Footer />
      </div>
      <Kit app={product.id} pages={[{ href: "/", title: "Home" }, ...pages]} />
    </ThemeProvider>
  );
}
