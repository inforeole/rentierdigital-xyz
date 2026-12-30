import { ORIGIN, WEBSITE, linkInteraction, plausiblePageview, trackingPage } from "./analytics.ts";
import { CONSENT_EVENT, readConsent } from "./consent.ts";
import { startMeasurement } from "./umami-browser.ts";

/** Champs, formulaires, recherche et bandeau : ni enregistrés, ni comptés. */
const PRIVATE = "input,textarea,select,[contenteditable],form,iframe,[data-private],[data-consent],#search-panel,#nl-popup";

export function measure(): void {
  const panel = document.querySelector<HTMLElement>("[data-consent]");
  const page = trackingPage(new URL(location.href), panel?.dataset.consentPage);
  const affiliates = panel?.dataset.affiliate;
  if (!page || !affiliates) return;
  const track = startMeasurement({
    page, website: WEBSITE, endpoint: "/api/u-92f8b1", block: PRIVATE, consent: readConsent, consentEvent: CONSENT_EVENT,
    started() {
      void fetch("/api/event", {
        method: "POST", credentials: "omit", referrerPolicy: "origin", keepalive: true, signal: AbortSignal.timeout(8000),
        headers: { "Content-Type": "text/plain" }, body: plausiblePageview(page, document.referrer),
      }).catch(() => undefined);
    },
  });
  document.addEventListener("click", ({ target }) => {
    if (!(target instanceof Element) || target.closest(PRIVATE)) return;
    if (target.closest("#search-toggle")) { track({ name: "search_open" }); return; }
    const affiliate = target.closest(affiliates);
    const link = target.closest("a[href]");
    const control = affiliate ?? link;
    if (!control) return;
    const zone = control.closest("header,footer,aside,main")?.localName ?? "";
    const action = linkInteraction(link?.getAttribute("href") ?? "", zone, affiliate !== null);
    if (action) track(action);
  }, true);
  document.addEventListener("copy", ({ target }) => {
    if (target instanceof Element && target.closest("pre")) track({ name: "code_copy" });
  }, true);

  const article = document.querySelector("article .prose");
  if (!article || !page.startsWith(ORIGIN + "/blog/")) return;
  const depths = ["50", "90"];
  const progress = (): void => {
    if (!readConsent().analytics) return;
    const { top, height } = article.getBoundingClientRect();
    while (depths[0] && (window.innerHeight - top) / height * 100 >= Number(depths[0])) {
      track({ name: "article_read", data: { depth: depths[0] } });
      depths.shift();
    }
    if (!depths.length) window.removeEventListener("scroll", progress);
  };
  window.addEventListener("scroll", progress, { passive: true });
}
