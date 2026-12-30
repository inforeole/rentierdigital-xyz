/** Liste fermée : une nouvelle page fixe n'est pas mesurée tant qu'elle n'est pas ajoutée ici. */
const PAGES = ["/", "/blog", "/books", "/tools", "/about", "/prompt-contract", "/vibe-coding"];

/** Un article qui touche à la politique, à la santé, à l'intimité ou à l'IA sans garde-fous n'est jamais mesuré. */
const SENSITIVE = new RegExp([
  "politic", "election", "government", "\\bpolicy", "pentagon", "militar", "\\bwars?\\b", "weapon", "quitgpt",
  "uncensor", "abliterat", "nsfw", "porn", "erotic", "\\bsex", "\\badult", "\\bdating",
  "\\bhealth", "medical", "alzheimer", "therap", "psychiat", "depress", "suicid", "addict", "\\bdrugs?\\b",
  "religio", "racis", "abortion", "immigra", "casino", "betting", "doxx",
].join("|"), "iu");

/** Chemin public à mesurer, ou `null`. `topics` reprend le titre, le slug et les tags d'un article. */
export function measuredPage(pathname: string, topics: readonly (string | undefined)[] = []): string | null {
  const path = pathname.replace(/\/+$/u, "") || "/";
  if (PAGES.includes(path) || /^\/blog\/page\/\d+$/u.test(path)) return path;
  if (!/^\/blog\/[a-z0-9-]+$/u.test(path) || !topics.length) return null;
  return SENSITIVE.test([path, ...topics].join(" ")) ? null : path;
}
