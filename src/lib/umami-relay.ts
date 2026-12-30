import { BlockList, isIP } from "node:net";
import { ORIGIN, WEBSITE } from "./analytics.js";

type Action = "send" | "record";
type Json = Record<string, unknown>;
const LIMITS = { send: 16 * 1024, record: 1024 * 1024 };
const TIMEOUT = 8000;

const object = (v: unknown): v is Json => v !== null && typeof v === "object" && !Array.isArray(v);
const only = (value: Json, keys: readonly string[]): boolean => Object.keys(value).every(key => keys.includes(key));
const word = (v: unknown, max = 50): v is string => typeof v === "string" && v.length <= max && /^[a-z0-9_-]+$/u.test(v);

/** https://www.cloudflare.com/ips/ relevé le 30 décembre 2026. */
const cloudflare = new BlockList();
for (const range of [
  "173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22", "141.101.64.0/18", "108.162.192.0/18",
  "190.93.240.0/20", "188.114.96.0/20", "197.234.240.0/22", "198.41.128.0/17", "162.158.0.0/15", "104.16.0.0/13",
  "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22", "2400:cb00::/32", "2606:4700::/32", "2803:f800::/32",
  "2405:b500::/32", "2405:8100::/32", "2a06:98c0::/29", "2c0f:f248::/32",
]) {
  const [address = "", bits] = range.split("/");
  cloudflare.addSubnet(address, Number(bits), isIP(address) === 6 ? "ipv6" : "ipv4");
}

/**
 * Vercel écrase X-Real-IP avec l'adresse qui le contacte, ici Cloudflare.
 * CF-Connecting-IP n'est donc cru que si cette adresse appartient bien à Cloudflare.
 */
export function visitorIp(headers: Headers): string | null {
  const peer = headers.get("x-real-ip") ?? "";
  const family = isIP(peer);
  if (!family) return null;
  if (!cloudflare.check(peer, family === 6 ? "ipv6" : "ipv4")) return peer;
  const visitor = headers.get("cf-connecting-ip") ?? "";
  return isIP(visitor) ? visitor : null;
}

function publicUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 500) return false;
  try {
    const url = new URL(value);
    return url.origin === ORIGIN && ORIGIN + url.pathname === value;
  } catch { return false; }
}

function validSend(p: Json): boolean {
  return only(p, ["website", "hostname", "url", "name", "data"]) && p.hostname === new URL(ORIGIN).hostname && publicUrl(p.url)
    && (p.name === undefined || word(p.name))
    && (p.data === undefined || (p.name !== undefined && object(p.data) && Object.keys(p.data).length <= 5
      && Object.entries(p.data).every(([key, value]) => word(key) && word(value))));
}

function validRecord(p: Json): boolean {
  return only(p, ["website", "events", "timestamp"]) && Number.isSafeInteger(p.timestamp)
    && Array.isArray(p.events) && p.events.length > 0
    && p.events.every(e => object(e) && [2, 3, 4].some(type => type === e.type) && object(e.data)
      && (e.type !== 4 || publicUrl(e.data.href)));
}

function parseBody(action: Action, text: string): string | null {
  let body: unknown;
  try { body = JSON.parse(text); } catch { return null; }
  if (!object(body) || !only(body, ["type", "payload"]) || !object(body.payload) || body.payload.website !== WEBSITE) return null;
  const valid = action === "send" ? body.type === "event" && validSend(body.payload) : body.type === "record" && validRecord(body.payload);
  return valid ? JSON.stringify(body) : null;
}

const reply = (status: number, body: Json = {}): Response => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function relay(action: Action, request: Request): Promise<Response> {
  const { headers } = request;
  if (request.method !== "POST") return reply(405);
  if (headers.get("origin") !== ORIGIN) return reply(403);
  if (headers.get("content-type") !== "application/json" || headers.has("content-encoding")) return reply(415);
  if (new URL(request.url, ORIGIN).search) return reply(400);
  const agent = headers.get("user-agent") ?? "";
  const cache = headers.get("x-umami-cache");
  if (!agent || agent.length > 1024 || (cache === null ? action === "record" : !/^[\w.+/=-]{1,4096}$/u.test(cache))) return reply(400);
  if (Number(headers.get("content-length") ?? 0) > LIMITS[action]) return reply(413);
  // Vercel plafonne déjà le corps à 4,5 Mo avant d'appeler la fonction.
  const raw = await request.arrayBuffer();
  if (raw.byteLength > LIMITS[action]) return reply(413);
  const body = parseBody(action, new TextDecoder().decode(raw));
  if (body === null) return reply(400);

  const { UMAMI_RELAY_URL: base, UMAMI_RELAY_TOKEN: token } = process.env;
  if (!base?.startsWith("https://") || !token) {
    console.error("umami-relay: configuration absente");
    return reply(503);
  }
  const ip = visitorIp(headers);
  try {
    const response = await fetch(`${base}/api/${action}`, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(TIMEOUT), body,
      headers: {
        Authorization: `Bearer ${token}`, "Content-Type": "application/json", "User-Agent": agent, Origin: ORIGIN,
        ...(ip ? { "X-Visitor-IP": ip } : {}), ...(cache ? { "x-umami-cache": cache } : {}),
      },
    });
    if (!response.ok) {
      console.error(`umami-relay: ${action} refusé avec le statut ${String(response.status)}`);
      return reply(502);
    }
    const result: unknown = await response.json();
    return reply(200, object(result) && typeof result.cache === "string" ? { cache: result.cache } : {});
  } catch (error) {
    // Le nom suffit : le message de fetch peut contenir l'adresse du relais.
    console.error(`umami-relay: ${action} sans réponse (${error instanceof Error ? error.name : "inconnu"})`);
    return reply(504);
  }
}
