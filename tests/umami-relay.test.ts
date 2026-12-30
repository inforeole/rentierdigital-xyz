import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { relay, visitorIp } from "../src/lib/umami-relay.ts";

const ORIGIN = "https://rentierdigital.xyz";
const website = "679ef25c-1870-4f1d-99c9-2627f24bc40a";
const view = { type: "event", payload: { website, hostname: "rentierdigital.xyz", url: ORIGIN + "/blog" } };
const click = { type: "event", payload: { ...view.payload, name: "page_open", data: { zone: "main", page: "blog" } } };
const replay = { type: "record", payload: { website, timestamp: 1, events: [{ type: 4, timestamp: 1, data: { href: ORIGIN + "/blog" } }] } };
const saved = { url: process.env.UMAMI_RELAY_URL, token: process.env.UMAMI_RELAY_TOKEN };
const realFetch = globalThis.fetch;
const upstream = mock<(url: string, init: RequestInit) => Promise<Response>>(() => Promise.resolve(Response.json({ cache: "next", sessionId: "hidden" })));

function request(body: unknown, headers: Record<string, string | null> = {}, path = "/api/u-92f8b1/send", method = "POST"): Request {
  const all = new Headers({ origin: ORIGIN, "content-type": "application/json", "user-agent": "Mozilla/5.0", cookie: "secret=1",
    referer: ORIGIN + "/?private", "x-real-ip": "203.0.113.7", "cf-connecting-ip": "198.51.100.9" });
  for (const [key, value] of Object.entries(headers)) { if (value === null) all.delete(key); else all.set(key, value); }
  return new Request(ORIGIN + path, { method, headers: all, ...(method === "POST" ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}) });
}
const status = async (...args: Parameters<typeof request>): Promise<number> => (await relay("send", request(...args))).status;

beforeEach(() => {
  process.env.UMAMI_RELAY_URL = "https://relay.example";
  process.env.UMAMI_RELAY_TOKEN = "test-token";
  upstream.mockClear();
  globalThis.fetch = upstream as unknown as typeof fetch;
  spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  globalThis.fetch = realFetch;
  mock.restore();
  for (const [key, value] of [["UMAMI_RELAY_URL", saved.url], ["UMAMI_RELAY_TOKEN", saved.token]] as const) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

test("le relais reçoit le contrat exact et le navigateur seulement le cache", async () => {
  const response = await relay("send", request(click, { "x-umami-cache": "abc.def" }));
  expect([response.status, response.headers.get("cache-control"), await response.json()]).toEqual([200, "no-store", { cache: "next" }]);
  const [url, init] = upstream.mock.calls[0] ?? [];
  expect(url).toBe("https://relay.example/api/send");
  expect(init?.headers).toEqual({ Authorization: "Bearer test-token", "Content-Type": "application/json", "User-Agent": "Mozilla/5.0",
    Origin: ORIGIN, "X-Visitor-IP": "203.0.113.7", "x-umami-cache": "abc.def" });
  expect(init?.body).toBe(JSON.stringify(click));
});

test("record exige le cache et passe par son propre chemin", async () => {
  expect((await relay("record", request(replay))).status).toBe(400);
  expect((await relay("record", request(replay, { "x-umami-cache": "abc" }))).status).toBe(200);
  expect(upstream.mock.calls.map(([url]) => url)).toEqual(["https://relay.example/api/record"]);
  expect((await relay("record", request(view, { "x-umami-cache": "abc" }))).status).toBe(400);
});

test("toute requête hors contrat est refusée sans appeler le relais", async () => {
  const p = click.payload;
  const event = (payload: unknown) => ({ type: "event", payload });
  expect(await status(view, {}, undefined, "GET")).toBe(405);
  for (const origin of [null, "https://www.rentierdigital.xyz", "https://rentierdigital.xyz.evil.example"]) expect(await status(view, { origin })).toBe(403);
  expect(await status(view, { "content-type": "text/plain" })).toBe(415);
  expect(await status(view, { "content-encoding": "gzip" })).toBe(415);
  expect(await status(view, {}, "/api/u-92f8b1/send?x=1")).toBe(400);
  expect(await status(view, { "user-agent": null })).toBe(400);
  expect(await status(view, { "x-umami-cache": "a b" })).toBe(400);
  expect(await status(event({ ...p, data: { zone: "x".repeat(17_000) } }))).toBe(413);
  for (const body of ["{", "[]", replay, event({ ...p, website: "c1c1fc74-c9d8-44e0-ae7f-99b3b76c23bc" }), event({ ...p, hostname: "evil.example" }),
    event({ ...p, url: ORIGIN + "/?q=private" }), event({ ...p, url: ORIGIN + "/#private" }), event({ ...p, url: "https://evil.example/" }),
    event({ ...p, referrer: "private" }), event({ ...p, data: { zone: "Free text" } }), event({ ...p, name: "Free text" }), { ...view, extra: 1 }]) {
    expect(await status(body), JSON.stringify(body)).toBe(400);
  }
  expect(upstream).not.toHaveBeenCalled();
});

test("une panne du relais reste bornée, sans rejeu ni détail exposé", async () => {
  upstream.mockImplementationOnce(() => Promise.resolve(new Response("secret", { status: 500 })));
  const refused = await relay("send", request(view));
  expect([refused.status, await refused.json()]).toEqual([502, {}]);
  upstream.mockImplementationOnce(() => Promise.reject(new DOMException("https://relay.example", "TimeoutError")));
  expect(await status(view)).toBe(504);
  expect(upstream).toHaveBeenCalledTimes(2);
  delete process.env.UMAMI_RELAY_TOKEN;
  expect(await status(view)).toBe(503);
  expect(upstream).toHaveBeenCalledTimes(2);
});

test("l'adresse du visiteur vient de la plateforme, jamais d'un en-tête falsifiable", () => {
  const ip = (headers: Record<string, string>) => visitorIp(new Headers(headers));
  expect(ip({ "x-real-ip": "172.70.1.2", "cf-connecting-ip": "198.51.100.9" })).toBe("198.51.100.9");
  expect(ip({ "x-real-ip": "2606:4700::1", "cf-connecting-ip": "2001:db8::1" })).toBe("2001:db8::1");
  expect(ip({ "x-real-ip": "203.0.113.7", "cf-connecting-ip": "198.51.100.9" })).toBe("203.0.113.7");
  expect(ip({ "x-real-ip": "172.70.1.2" })).toBeNull();
  expect(ip({ "cf-connecting-ip": "198.51.100.9", "x-forwarded-for": "198.51.100.9" })).toBeNull();
});
