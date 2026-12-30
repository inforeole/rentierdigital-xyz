// Repris de ~/dv/ecom/shared/umamiBrowser.ts (commit 9f81f764f), avec `started` en plus.
import { createCollector, sendUmami, type Interaction, type Permissions } from "./umami.ts";

interface Website {
  website: string;
  endpoint: string;
  page: string;
  consent(): Permissions;
  consentEvent: string;
  block: string;
  /** Appelé à chaque page vue mesurée, donc toujours après un accord. */
  started?(): void;
}

export function startMeasurement(options: Website): (action: Interaction) => void {
  let collector: ReturnType<typeof createCollector> | undefined;
  let ready: Promise<boolean> | undefined;
  let generation = 0;
  let recording = false;
  let stop: (() => void) | undefined;
  let limit = 0;
  let interval = 0;
  let pending: unknown[] = [];
  let suspended = false;
  function flush(): void {
    if (pending.length) void collector?.record(pending.splice(0));
  }
  function finish(): void {
    generation++;
    window.clearTimeout(limit);
    window.clearInterval(interval);
    stop?.();
    stop = undefined;
    pending = [];
  }
  async function begin(version: number): Promise<void> {
    if (!await ready || generation !== version || !options.consent().replay) return;
    const { record } = await import("@rrweb/record");
    if (generation !== version || !options.consent().replay) return;
    stop = record({
      maskAllInputs: true, maskTextSelector: "*", blockSelector: options.block,
      inlineStylesheet: true, recordCanvas: false, recordCrossOriginIframes: false,
      slimDOMOptions: true, sampling: { mousemove: 150, scroll: 200 },
      emit(event) {
        if (version !== generation) return;
        pending.push(event);
        // Envoyer l'instantané dès sa création, avant tout départ de page.
        if ((typeof event.data === "object" && event.data !== null && Object.hasOwn(event.data, "node")) || pending.length >= 80) flush();
      },
    });
    interval = window.setInterval(flush, 5000);
    limit = window.setTimeout(() => { flush(); finish(); }, 300000);
  }
  function sync(): void {
    const { analytics, replay } = options.consent();
    if (suspended || !analytics) {
      finish();
      recording = false;
      collector = undefined;
      ready = undefined;
      return;
    }
    if (!collector) {
      collector = createCollector({ ...options, send: sendUmami });
      ready = collector.event();
      options.started?.();
    }
    if (replay === recording) return;
    recording = replay;
    finish();
    if (replay) void begin(generation).catch(finish);
  }
  document.addEventListener(options.consentEvent, sync);
  document.addEventListener("visibilitychange", () => { if (document.hidden) flush(); else sync(); });
  window.addEventListener("pagehide", () => { flush(); suspended = true; sync(); });
  window.addEventListener("pageshow", () => { suspended = false; sync(); });
  window.addEventListener("storage", sync);
  sync();
  return action => { void collector?.event(action); };
}
