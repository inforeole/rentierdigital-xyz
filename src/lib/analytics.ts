import type { Interaction } from "./umami.ts";

export const ORIGIN = "https://rentierdigital.xyz";
export const WEBSITE = "679ef25c-1870-4f1d-99c9-2627f24bc40a";

const PAGES = new Map([
  ["/", "home"], ["/blog", "blog"], ["/books", "books"], ["/tools", "tools"], ["/about", "about"],
  ["/prompt-contract", "prompt-contract"], ["/vibe-coding", "vibe-coding"], ["/legal", "legal"],
]);
const BOOKS = new Map([["B0GYQHLSCB", "vibe-coding"], ["B0GS3PN5PW", "prompt-contract"]]);
const SITES = new Map([["github.com", "github"], ["medium.com", "medium"]]);
const ZONES = ["header", "footer", "aside", "main"];

/** `page` vient du build : une adresse inconnue, un autre domaine ou un aperçu ne sont jamais mesurés. */
export function trackingPage(url: URL, page: string | undefined): string | null {
  return page && url.origin === ORIGIN && (url.pathname.replace(/\/+$/u, "") || "/") === page ? ORIGIN + page : null;
}

/** Seules des valeurs de listes fermées sortent d'ici : ni destination, ni texte, ni paramètre. */
export function linkInteraction(href: string, zone: string, affiliate: boolean): Interaction | null {
  const data = { zone: ZONES.includes(zone) ? zone : "other" };
  if (affiliate) return { name: "affiliate_click", data };
  let url: URL;
  try { url = new URL(href, ORIGIN); } catch { return null; }
  if (url.protocol !== "https:") return null;
  if (url.origin === ORIGIN) {
    const page = PAGES.get(url.pathname);
    if (page) return { name: "page_open", data: { ...data, page } };
    if (/^\/blog\/page\/\d+$/u.test(url.pathname)) return { name: "blog_page_open", data };
    if (/^\/blog\/[a-z0-9-]+$/u.test(url.pathname)) return { name: "article_open", data };
    return url.pathname.startsWith("/go/") ? { name: "offer_click", data } : null;
  }
  const book = BOOKS.get(/\/dp\/([A-Z0-9]{10})(?:\/|$)/u.exec(url.pathname)?.[1] ?? "");
  if (book) return { name: "book_store", data: { ...data, book } };
  return { name: "outbound_click", data: { ...data, site: SITES.get(url.hostname) ?? "other" } };
}

/** Plausible reçoit la page sans paramètre et le seul domaine de provenance. */
export function plausiblePageview(page: string, referrer: string): string {
  let origin: string | null = null;
  try { origin = new URL(referrer).origin; } catch { /* Visite directe. */ }
  return JSON.stringify({ n: "pageview", u: page, d: "rentierdigital.xyz", r: origin });
}
