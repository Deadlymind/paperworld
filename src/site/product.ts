export const product = {
  id: "paperworld",
  name: "PaperWorld",
  url: "https://paperworld.deadlymind.com",
  source: "https://github.com/Deadlymind/paperworld",
  headline: "Create printable papercraft models with fold guides",
  description: "Turn a 3D shape into a sheet of paper you can print, cut, fold and glue. With numbered edges and a step-by-step gluing guide.",
} as const;

export const pages = [
  { href: "/editor/", title: "Workshop" },
  { href: "/guide/", title: "How it works" },
  { href: "/faq/", title: "FAQ" },
  { href: "/privacy/", title: "Privacy" },
] as const;

/** What the workshop keeps on this device: the current model, and a file on its way from the home page. */
export const drafts = ["workshop", "handover"] as const;
