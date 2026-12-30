// Repris de ~/dv/ecom/shared/umami.ts (commit 9f81f764f), avec `cleanCss` en plus : reporter ici ses corrections.
/** Les pages et noms d'événement viennent des listes fermées du site. */
export interface Interaction { name: string; data?: Record<string, string> }
export interface Permissions { analytics: boolean; replay: boolean }
interface CollectorOptions {
  website: string;
  endpoint: string;
  page: string;
  consent: () => Permissions;
  send: (url: string, body: string, cache?: string) => Promise<{ cache?: string }>;
}

const object = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const layout = /^(?:id|class|hidden|open|role|type|disabled|dir|lang|aria-(?:expanded|pressed|hidden)|width|height|viewBox|fill|stroke|d|transform|rr_width|rr_height|_cssText|data-astro-cid-[a-z0-9]+)$/u;

/** Une feuille de style peut porter des adresses et du texte affiché, par exemple celle d'une extension du navigateur. */
const cleanCss = (css: unknown): unknown => typeof css !== "string" ? css : css
  .replace(/@import[^;]*;?/giu, "")
  .replace(/url\(\s*(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|(?:\\.|[^)\\])*)\s*\)/giu, "none")
  .replace(/(content\s*:\s*)[^;}"']*(?:(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')[^;}"']*)+/giu, '$1""');

/** rrweb masque le texte mais conserve par défaut URL, attributs, mutations et valeurs des contrôles. */
export function filterRecording(event: unknown, page: string): unknown {
  if (!object(event) || !object(event.data)) return null;
  if (event.type === 4) return { type: 4, timestamp: event.timestamp, data: { href: page, width: event.data.width, height: event.data.height } };
  if (event.type === 3 && ![0, 1, 2, 3, 4, 6, 12].includes(Number(event.data.source))) return null;
  if (event.type !== 2 && event.type !== 3) return null;
  function clean(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(clean);
    if (!object(value)) return value;
    const out: Record<string, unknown> = {};
    for (const [k, child] of Object.entries(value)) {
      if (k === "attributes" && object(child)) {
        out[k] = Object.fromEntries(Object.entries(child).filter(([attr]) => layout.test(attr))
          .map(([attr, content]) => [attr, attr === "_cssText" ? cleanCss(content) : content]));
      } else if (k === "textContent" || k === "text" || k === "value") {
        out[k] = value.isStyle === true ? cleanCss(child) : "•••";
      } else if (!["href", "src", "url"].includes(k)) out[k] = clean(child);
    }
    return out;
  }
  return clean(event);
}

export function createCollector({ website, endpoint, page, consent, send }: CollectorOptions) {
  let cache: string | undefined;
  const url = new URL(page);
  url.search = "";
  url.hash = "";
  return {
    async event(action?: Interaction): Promise<boolean> {
      if (!consent().analytics) return false;
      const payload = { website, hostname: url.hostname, url: url.href, ...action };
      const response = await send(endpoint + "/send", JSON.stringify({ type: "event", payload }), cache);
      if (!consent().analytics) return false;
      cache = response.cache ?? cache;
      return Boolean(cache);
    },
    async record(batch: readonly unknown[]): Promise<void> {
      const allowed = consent();
      if (!allowed.analytics || !allowed.replay || !cache) return;
      const events = batch.map(item => filterRecording(item, url.href)).filter(item => item !== null);
      if (!events.length) return;
      const payload = { website, events, timestamp: Math.floor(Date.now() / 1000) };
      await send(endpoint + "/record", JSON.stringify({ type: "record", payload }), cache);
    },
  };
}

export async function sendUmami(url: string, body: string, cache?: string): Promise<{ cache?: string }> {
  try {
    const response = await fetch(url, {
      method: "POST", credentials: "omit", referrerPolicy: "origin", redirect: "error", mode: "same-origin",
      headers: { "Content-Type": "application/json", ...(cache ? { "x-umami-cache": cache } : {}) },
      body, signal: AbortSignal.timeout(8000), keepalive: new Blob([body]).size < 55000,
    });
    if (response.ok) {
      const result: unknown = await response.json();
      if (object(result) && typeof result.cache === "string") return { cache: result.cache };
    }
  } catch { /* La navigation ne dépend pas de la mesure. */ }
  return {};
}
