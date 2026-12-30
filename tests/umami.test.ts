import { expect, test } from "bun:test";
import { linkInteraction, plausiblePageview, trackingPage } from "../src/lib/analytics.ts";
import { createConsentStore } from "../src/lib/consent.ts";
import { measuredPage } from "../src/lib/measured-pages.ts";
import { createCollector, filterRecording } from "../src/lib/umami.ts";

const none = { analytics: false, replay: false };

test("seules les pages publiques prévues sont mesurables", () => {
  for (const path of ["/", "/blog", "/blog/page/3", "/books", "/tools", "/about", "/prompt-contract", "/vibe-coding"]) {
    expect(measuredPage(path)).toBe(path);
  }
  for (const path of ["/legal", "/404", "/kit/forgejo-mirror", "/vibe-coding/avis", "/vibe-coding/review", "/rentier-digital-ia/avis",
    "/prompt-contract/saas", "/medium-import/article", "/wizard-links", "/test-avif", "/go/wizard", "/blog/a/b", "/unknown"]) {
    expect(measuredPage(path, ["AI agents"]), path).toBeNull();
  }
});

test("un article sensible, ou dont le sujet manque, n'est pas mesuré", () => {
  expect(measuredPage("/blog/claude-code-hooks-survival-guide/", ["Claude Code hooks", "AI Agents"])).toBe("/blog/claude-code-hooks-survival-guide");
  expect(measuredPage("/blog/claude-code-hooks-survival-guide")).toBeNull();
  for (const slug of ["uncensored-ai-models-agents-abliterated", "abliterated-ai-model-coding-api", "ai-uncensored-monetization-digital-rentier-2026",
    "anthropic-ethics-controversy-pentagon-dirty-compute", "claude-fable-5-government-ban-ai-restrictions", "claude-ai-doxxing-privacy-cleanup-guide"]) {
    expect(measuredPage("/blog/" + slug, ["AI"]), slug).toBeNull();
  }
  expect(measuredPage("/blog/neutral", ["Neutral title", "Mental Health"])).toBeNull();
});

test("la page mesurée est celle du build, sur le domaine public, sans paramètre", () => {
  expect(trackingPage(new URL("https://rentierdigital.xyz/blog/a?email=private#private"), "/blog/a")).toBe("https://rentierdigital.xyz/blog/a");
  expect(trackingPage(new URL("https://rentierdigital.xyz/"), "/")).toBe("https://rentierdigital.xyz/");
  for (const [url, page] of [["https://rentierdigital.xyz/private", "/404"], ["https://preview.vercel.app/", "/"], ["http://localhost:4321/", "/"],
    ["https://rentierdigital.xyz/legal", undefined]] as const) expect(trackingPage(new URL(url), page), url).toBeNull();
});

test("les événements ne reprennent ni destination, ni slug, ni paramètre", () => {
  expect(linkInteraction("/blog/private?x=private", "aside", false)).toEqual({ name: "article_open", data: { zone: "aside" } });
  expect(linkInteraction("https://www.amazon.com/dp/B0GYQHLSCB?tag=private", "main", false)).toEqual({ name: "book_store", data: { zone: "main", book: "vibe-coding" } });
  expect(linkInteraction("https://private.example/private", "private", false)).toEqual({ name: "outbound_click", data: { zone: "other", site: "other" } });
  expect(linkInteraction("https://private.example/", "main", true)).toEqual({ name: "affiliate_click", data: { zone: "main" } });
  for (const href of ["mailto:private@example.com", "/private", "javascript:private"]) expect(linkInteraction(href, "main", false)).toBeNull();
});

test("Plausible reçoit la page nue et le seul domaine de provenance", () => {
  const page = "https://rentierdigital.xyz/blog";
  expect(JSON.parse(plausiblePageview(page, "https://search.example/private?q=private"))).toEqual({ n: "pageview", u: page, d: "rentierdigital.xyz", r: "https://search.example" });
  expect(JSON.parse(plausiblePageview(page, "")).r).toBeNull();
});

test("le replay ne garde ni texte, ni saisie, ni adresse, y compris dans les mutations", () => {
  const events = [
    { type: 4, data: { href: "https://rentierdigital.xyz/?q=private#private", width: 900 } },
    { type: 2, data: { node: { attributes: { href: "/blog?email=private", src: "private", style: "private", value: "private", class: "card" }, childNodes: [{ textContent: "private" }] } } },
    { type: 3, data: { source: 0, adds: [{ node: { attributes: { href: "private" }, textContent: "private" } }], attributes: [{ attributes: { "aria-label": "private", value: "private" } }], texts: [{ value: "private" }] } },
    { type: 3, data: { source: 5, text: "private" } },
    { type: 5, data: { tag: "private" } },
  ];
  const payload = JSON.stringify(events.map(event => filterRecording(event, "https://rentierdigital.xyz/")));
  expect(payload).not.toContain("private");
  expect(payload).toContain("card");
});

test("les styles du replay perdent leurs adresses et leurs textes, pas leur mise en page", () => {
  const css = `@import "https://private.example/a;b.css";@import url(private.css);.a{color:red;background:url("private)1.png") no-repeat;content:"pri\\"vate; }"}`
    + `.b::after{--tw-content:'private';content:"x" counter(n) "private";width:2px}.c{background:url(private.png),url('private')}[type="text"]{height:3px}`;
  const event = { type: 2, data: { node: { attributes: { _cssText: css }, childNodes: [{ isStyle: true, textContent: css }] } } };
  const output = JSON.stringify(filterRecording(event, "https://rentierdigital.xyz/"));
  expect(output).not.toMatch(/private|vate|url\(|@import/u);
  for (const kept of ["color:red", "width:2px", "height:3px"]) expect(output.split(kept)).toHaveLength(3);
});

test("le collecteur respecte refus, mesure seule, replay et retrait", async () => {
  const requests: string[] = [];
  let consent = { ...none };
  const collector = createCollector({ website: "test", endpoint: "/events", page: "https://rentierdigital.xyz/", consent: () => consent,
    send: (target, body) => { requests.push(target + body); return Promise.resolve({ cache: "token" }); } });
  await collector.event();
  expect(requests).toEqual([]);
  consent = { analytics: true, replay: false };
  await collector.event();
  await collector.record([{ type: 4, data: {} }]);
  expect(requests).toHaveLength(1);
  consent.replay = true;
  await collector.record([{ type: 4, data: {} }]);
  expect(requests[1]).toStartWith("/events/record");
  consent = { ...none };
  await collector.event({ name: "search_open" });
  await collector.record([{ type: 4, data: {} }]);
  expect(requests).toHaveLength(2);
});

test("le choix se garde 180 jours, l'enregistrement exige la mesure et un retrait vaut pour les autres onglets", () => {
  const values = new Map<string, string>();
  const start = Date.parse("2026-12-30T10:00:00Z");
  let now = start;
  let blocked = false;
  const guard = (): void => { if (blocked) throw new DOMException("blocked", "SecurityError"); };
  const storage = {
    getItem: (key: string) => { guard(); return values.get(key) ?? null; },
    setItem: (key: string, value: string) => { guard(); values.set(key, value); },
    removeItem: (key: string) => { guard(); values.delete(key); },
  };
  const open = () => createConsentStore(() => storage, () => now);
  const tab = open();
  const other = open();
  expect([tab.read(), tab.decided()]).toEqual([none, false]);
  tab.save({ analytics: false, replay: true });
  expect([other.read(), other.decided()]).toEqual([none, true]);
  tab.save({ analytics: true, replay: true });
  expect(other.read()).toEqual({ analytics: true, replay: true });
  other.save(none);
  expect(tab.read()).toEqual(none);
  tab.save({ analytics: true, replay: false });
  now = start + 180 * 86_400_000;
  expect([tab.read(), tab.decided()]).toEqual([none, false]);
  now = start;
  blocked = true;
  expect(tab.save(none)).toBe(false);
  blocked = false;
  expect(tab.read()).toEqual(none);
  values.set("measurement-consent", "{");
  expect(other.read()).toEqual(none);
});
