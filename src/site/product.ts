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

const sign = "paperworld-work";
/** Tells the next visit that this browser keeps a model. The model itself lies in a database that answers too late. */
export function remember(): void {
  try {
    localStorage.setItem(sign, "1");
  } catch {
    // Without it the sample shows for a moment, which does no harm.
  }
}
export function forget(): void {
  try {
    localStorage.removeItem(sign);
  } catch {
    // Nothing was kept then.
  }
}
/** Runs before the workshop is drawn: whoever comes back or follows a link should not see the sample first. */
export const waitForWork = `try{if(/^#(m=|open$)/.test(location.hash)||localStorage.getItem("${sign}")){const page=document.documentElement;page.dataset.fetching="";setTimeout(()=>{delete page.dataset.fetching},4000)}}catch{}`;
