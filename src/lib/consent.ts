// Repris de ~/dv/ecom/sites/toolkosten-de/src/scripts/consent.ts (commit 9f81f764f), en anglais comme le site.
export interface Consent { analytics: boolean; replay: boolean }
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const KEY = "measurement-consent";
const VERSION = 1;
const MAX_AGE = 180 * 86_400_000;
/** Émis sur `document` après chaque choix, avec le consentement en `detail`. */
export const CONSENT_EVENT = "measurement:consent";

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

/** Tout ce qui est absent, illisible, d'une autre version ou périmé vaut « aucun choix ». */
function parseChoice(source: string | null, now: number): Consent | null {
  if (source === null) return null;
  let value: unknown;
  try { value = JSON.parse(source); } catch { return null; }
  if (!isRecord(value) || value.version !== VERSION) return null;
  const { analytics, replay, savedAt } = value;
  if (typeof analytics !== "boolean" || typeof replay !== "boolean" || typeof savedAt !== "number") return null;
  const age = now - savedAt;
  return age >= 0 && age < MAX_AGE ? { analytics, replay: analytics && replay } : null;
}

export function createConsentStore(storage: () => Store, now: () => number) {
  /** Choix que le navigateur a refusé d'écrire : il vaut pour cette page et prime sur l'ancien. */
  let unsaved: Consent | null = null;
  const choice = (): Consent | null => {
    if (unsaved) return unsaved;
    try { return parseChoice(storage().getItem(KEY), now()); } catch { return null; }
  };
  return {
    read: (): Consent => ({ ...(choice() ?? { analytics: false, replay: false }) }),
    decided: (): boolean => choice() !== null,
    /** Rend `false` si le choix ne survivra pas à la page. */
    save({ analytics, replay }: Consent): boolean {
      const next = { analytics, replay: analytics && replay };
      try {
        storage().setItem(KEY, JSON.stringify({ version: VERSION, ...next, savedAt: now() }));
        unsaved = null;
        return true;
      } catch {
        unsaved = next;
        // Un ancien accord ne doit pas revenir au prochain chargement.
        try { storage().removeItem(KEY); } catch { /* Stockage bloqué : il n'est pas lisible non plus. */ }
        return false;
      }
    },
    refresh(): void { unsaved = null; },
  };
}

const store = createConsentStore(() => localStorage, () => Date.now());
export const readConsent = (): Consent => store.read();

// Enregistré à l'import, donc avant l'écouteur de tout script qui importe `readConsent`.
if (typeof window !== "undefined") {
  window.addEventListener("storage", ({ key }) => { if (key === KEY || key === null) store.refresh(); });
}

export function setupConsent(): void {
  const panel = document.querySelector<HTMLDialogElement>("[data-consent]");
  const analytics = panel?.querySelector<HTMLInputElement>("[data-consent-analytics]");
  const replay = panel?.querySelector<HTMLInputElement>("[data-consent-replay]");
  const options = panel?.querySelector<HTMLElement>("[data-consent-options]");
  const choose = panel?.querySelector<HTMLButtonElement>("[data-consent-choose]");
  const save = panel?.querySelector<HTMLButtonElement>("[data-consent-save]");
  const close = panel?.querySelector<HTMLButtonElement>("[data-consent-close]");
  const opener = document.querySelector<HTMLButtonElement>("[data-consent-open]");
  const status = document.querySelector<HTMLElement>("[data-consent-status]");
  if (!panel || !analytics || !replay || !options || !choose || !save || !close || !opener || !status) return;
  const asks = panel.hasAttribute("data-consent-page");

  const follow = (): void => {
    replay.disabled = !analytics.checked;
    if (!analytics.checked) replay.checked = false;
  };
  const fill = (): void => {
    const consent = readConsent();
    analytics.checked = consent.analytics;
    replay.checked = consent.replay;
    follow();
  };
  const expand = (open: boolean): void => {
    options.hidden = save.hidden = !open;
    choose.hidden = open;
  };
  const show = (details: boolean): void => {
    fill();
    expand(details);
    close.hidden = asks && !store.decided();
    status.textContent = "";
    panel.hidden = false;
    if (!panel.open) panel.showModal();
    panel.focus({ preventScroll: true });
  };
  const hide = (): void => {
    const focused = panel.contains(document.activeElement);
    panel.close();
    panel.hidden = true;
    if (focused) opener.focus({ preventScroll: true });
  };
  const announce = (): void => {
    document.dispatchEvent(new CustomEvent<Consent>(CONSENT_EVENT, { detail: readConsent() }));
  };
  const decide = (consent: Consent): void => {
    const kept = store.save(consent);
    announce();
    hide();
    status.textContent = kept ? "Your choice is saved."
      : "Your browser did not save your choice. It applies until you leave this page.";
    setTimeout(() => { status.textContent = ""; }, 6000);
  };
  const sync = (): void => {
    if (store.decided()) hide();
    else if (asks) show(false);
  };

  analytics.addEventListener("change", follow);
  choose.addEventListener("click", () => { expand(true); analytics.focus(); });
  save.addEventListener("click", () => { decide({ analytics: analytics.checked, replay: replay.checked }); });
  close.addEventListener("click", hide);
  opener.addEventListener("click", () => { show(true); panel.focus(); });
  panel.addEventListener("cancel", (event) => {
    event.preventDefault();
    if (!close.hidden) hide();
  });
  // Escape belongs to the active dialog, not the newsletter behind it.
  panel.addEventListener("keydown", (event) => { if (event.key === "Escape") event.stopPropagation(); });
  for (const [selector, allowed] of [["[data-consent-reject]", false], ["[data-consent-accept]", true]] as const) {
    panel.querySelector(selector)?.addEventListener("click", () => { decide({ analytics: allowed, replay: allowed }); });
  }
  window.addEventListener("storage", ({ key }) => { if (key === KEY || key === null) sync(); });
  // Une page restaurée depuis le cache avant/arrière n'a pas reçu les changements des autres onglets.
  window.addEventListener("pageshow", ({ persisted }) => { if (persisted) { announce(); sync(); } });
  opener.hidden = false;
  sync();
}
