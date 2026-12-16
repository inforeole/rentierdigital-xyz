# Exclusion de la page de revue

## Périmètre

Le lot retire uniquement `/vibe-coding/review` et `/vibe-coding/review/` des sitemaps générés.
Il conserve la page accessible et son `noindex, nofollow` volontaire, les exclusions existantes, les contenus et les protections générales.
Il ne crée aucune architecture ni aucun processus autonome.
Le sous-lot délégué ne réalise ni commit ni push ; aucun déploiement n’a été effectué pendant ce sous-lot.
Le GO de Phil couvre la correction et sa publication par la session coordinatrice.
Le worktree était propre au début, sur `aede62e65355ef5515dbc92b9609dc95b4e3e3a0`.

## Sources et reproduction

Le rapport initial se trouve dans `/Users/phil/Documents/audits/2026-12-16-exploration-sites/rapport.md`.
`final-confirm.jsonl`, dans le même dossier, établit la présence de `<loc>https://rentierdigital.xyz/vibe-coding/review</loc>` à 11:05:04 UTC.
`findings-confirm.jsonl` établit le HTTP 200 et la balise `noindex, nofollow` de cette page.
Les fiches `brain/services/rentierdigital-dashboard.md` et `brain/sites/rentierdigital.xyz.md`, sous `/Users/phil/dv/infra/`, distinguent le dashboard privé et la vitrine publique.

Une nouvelle lecture HTTP réelle, sans mutation, a confirmé ces observations le 16 décembre 2026 à 11:23:17 UTC.

| Document | Observation | SHA-256 du corps reçu |
| --- | --- | --- |
| `https://rentierdigital.xyz/sitemap-0.xml` | HTTP 200, `application/xml`, 332 URL, page de revue présente | `3fb9e87962438fd05403ad1d4bb723e9d6723ff85365ead27fe6d1f54ed256e7` |
| `https://rentierdigital.xyz/vibe-coding/review` | HTTP 200, `<meta name="robots" content="noindex, nofollow">` | `8fb60b2e7ef7713ed359fcf2b9aaedfde74e80e3ec6f9db5125b2a9511332359` |
| `https://rentierdigital.xyz/vibe-coding/review/` | Après redirection vers la variante sans slash, HTTP 200 et même balise | `8fb60b2e7ef7713ed359fcf2b9aaedfde74e80e3ec6f9db5125b2a9511332359` |
| `https://rentierdigital.xyz/robots.txt` | HTTP 200, `Allow: /`, seul `Disallow: /go/`, déclaration de `sitemap-index.xml` | `0f53d9cc6c9e368d0a5e19753183b0cee58cb551e5461fff8618d28dadf87157` |

Les réponses portent `server: cloudflare` et `x-vercel-id`.
Ces GET utilisent un User-Agent de navigateur ; ils ne prouvent pas l’absence universelle de filtrage des réseaux de robots.

## Correctif et validations

`astro.config.ts` ajoute une exclusion par chemin exact, avec un slash final facultatif, au filtre existant de `@astrojs/sitemap`.
L’empreinte SHA-256 de cette configuration passe de `e074eb84fd7793012a613d9f9ff2ecb9f7caf1111282fcdbff3d3f13e8c8a48b` à `9434b0f0fa7fbb1162a6dc0db9aa7c30c4d33705957bdf56892965b51c4f9052`.
`src/pages/vibe-coding/review.astro` reste inchangé, avec l’empreinte `b05f152dc31aff8758dd0a7953bac5700d75d5bed4dc33d2621a4bef4c141933`.
`public/robots.txt` reste également inchangé.

`tests/sitemap.test.ts` construit réellement deux petits sites Astro isolés avec l’intégration sitemap de la configuration du dépôt.
Il lit le XML produit avec `trailingSlash=never`, puis avec `trailingSlash=always`.
Les deux tests échouaient avant le correctif avec exactement l’URL de revue surnuméraire, puis réussissent après le correctif.
Ils vérifient aussi la conservation de l’accueil, de `/vibe-coding`, de `/vibe-coding/reviews` et de `/blog/review`, ainsi que les quatre exclusions utilitaires existantes.
Ils ne modélisent ni les contenus Convex ni les autres étapes du build de production.
Les fichiers et caches de chaque fixture sont supprimés en fin de test.

Le worktree ne contient pas `node_modules`.
Les validations ont donc utilisé une copie temporaire des sources concernées dans `/private/tmp/rentier-crawler-check-dif8_lnj`, avec un lien vers les dépendances existantes de `/Users/phil/dv/rentierdigital-xyz/node_modules`, sans installation ni copie de dépendances.
Astro 7.4.13 et `@astrojs/sitemap` 3.7.2 correspondent aux versions du manifeste.
Le test ciblé et le typage strict des sources concernées, complété pour inclure le nouveau test, réussissent.

```sh
timeout -k 30 90 bun test tests/sitemap.test.ts
timeout -k 30 60 bun run typecheck
git diff --check
test -s docs/crawler-fix-2026-12-16.md
```

La commande `typecheck` habituelle ne sélectionne pas le nouveau fichier de test.
La vérification supplémentaire a utilisé une configuration temporaire reprenant `tsconfig.affiliate.json` et ajoutant `tests/sitemap.test.ts` à `include`, sans modifier le projet ni affaiblir ses options.

## Publication et retour arrière

La vitrine appartient au dépôt `inforeole/rentierdigital-xyz` et au projet Vercel `rentierdigital-xyz`, identifiant `prj_iRR7N6JL3WUx4VrjUOKPDWsEbkCd`.
Ces métadonnées proviennent du fichier local `/Users/phil/dv/rentierdigital-xyz/.vercel/project.json` ; l’API Vercel et la référence active n’ont pas été interrogées dans ce lot.
Le dashboard appartient au dépôt distinct `rentierdigital`, tourne sur `rentierdigital.mesh:3013` et possède une surface machine Vercel distincte.
Il ne doit pas être redéployé pour cette correction.

`README.md` renvoie à `docs/github-ci.md` pour la livraison.
`vercel.json` désactive le déploiement Git natif de `main` et configure `bun --bun run build`.
`.github/workflows/deploy-vercel.yml` déclenche le hook `ASTRO_VERCEL_DEPLOY_HOOK` sur un push de code vers `main` ou un déclenchement manuel.
Cette voie reconstruit toute la vitrine, lit les billets Convex, traite les images et régénère Pagefind.
Elle ne constitue donc pas une publication du seul sitemap et pourrait publier des modifications de contenu étrangères à ce lot.

Aucun mécanisme existant de remplacement isolé du sitemap n’a été trouvé dans les procédures consultées.
Aucune commande de publication ciblée n’est donc présentée comme sûre ou exécutée.
Le superviseur doit établir une voie qui préserve le reste du déploiement actif avant publication ; déclencher aveuglément le workflow existant ne respecte pas cette contrainte.
Il devra relever la référence Vercel active avant toute bascule pour permettre son rétablissement par la procédure de rollback Vercel du projet.
Le retour arrière du code consiste à retirer uniquement le nouveau prédicat d’exclusion ; il remettrait volontairement le défaut dans les générations suivantes.

Après publication, le superviseur doit relire `sitemap-index.xml` et ses enfants, vérifier l’absence des deux variantes, puis vérifier le HTTP 200 et `noindex, nofollow` de la page.
Si aucune autre publication ne survient, la comparaison doit montrer exactement une URL retirée et aucune ajoutée ; le sitemap observé passerait alors de 332 à 331 URL.
Il doit aussi comparer les autres URL et métadonnées XML, conserver les protections Cloudflare et ne purger que les documents sitemap si leur cache reste ancien.
La production n’est pas déclarée corrigée par ce lot.

## Limites connexes

Aucun `AGENTS.md` ni constat errlog local n’existe dans ce dépôt ou dans son clone principal au moment de la lecture.
Le périmètre autorisé ne permet pas de créer ce fichier ou de modifier la supervision ; ce point reste au superviseur, avant une éventuelle livraison plus large.
Ce correctif de filtre ne crée ni ne modifie un processus autonome de production.
