# Mesure des visites et replays

Le site ne mesure rien avant un accord explicite.
Le visiteur accepte la mesure seule, ou la mesure et les replays, puis change d'avis avec « Privacy settings » en pied de page.
Un retrait arrête aussitôt la collecte, y compris dans les autres onglets.
Le même accord commande Umami et Plausible.

## Pages mesurées

`src/lib/measured-pages.ts` porte la liste fermée des pages fixes et les sujets qui écartent un article.
Les mentions légales, la 404, les pages de formulaire, les pages QR et les imports Medium ne mesurent rien.
Une nouvelle page fixe n'est mesurée qu'après son ajout à cette liste.

## Données envoyées

Le navigateur envoie la page sans paramètre et des événements issus de listes fermées (`src/lib/analytics.ts`).
Les replays masquent les textes, bloquent les formulaires, la recherche et la fenêtre de newsletter, et retirent toutes les adresses.
`src/lib/umami.ts`, `umami-browser.ts` et `consent.ts` reprennent la logique de `~/dv/ecom`.

## Relais

`api/u-92f8b1/send.ts` et `record.ts` valident et réencodent le JSON, puis l'envoient au relais central en huit secondes au plus, sans rejeu.
Les corps sont limités à 16 Kio pour `send` et à 1 Mio pour `record`.
Cloudflare précède Vercel, donc la fonction ne lit `CF-Connecting-IP` que si `X-Real-IP`, posé par Vercel, appartient à Cloudflare.
Les plages de Cloudflare vivent dans `src/lib/umami-relay.ts` et se comparent à https://www.cloudflare.com/ips/ en cas de changement.
Un échec du relais s'écrit dans les journaux Vercel et ne gêne pas la navigation.

## Variables Vercel

Les valeurs viennent d'Infisical, projet `umami`, environnement `dev`.
Lancer cette commande depuis un dossier lié au projet Vercel, une fois le relais prêt, puis déployer.

```bash
~/dv/agent-shared/scripts/infisical-agent-run --projectId 0dbba2b8-8fad-4876-b812-6a6ab0093104 --env dev -- sh -euc '
  printf %s "${UMAMI_RELAY_URL:?}" | vercel env add UMAMI_RELAY_URL production --sensitive --force
  printf %s "${UMAMI_RELAY_TOKEN_RENTIERDIGITAL:?}" | vercel env add UMAMI_RELAY_TOKEN production --sensitive --force'
```

La valeur passe par l'entrée standard et n'apparaît ni dans les arguments ni dans la sortie.
Sans ces variables, la fonction répond 503 et le site continue de fonctionner.
