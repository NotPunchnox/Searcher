# Searcher — moteur OSINT éducatif

Un moteur de recherche OSINT **à but éducatif** qui interroge uniquement des
**sources publiques et légales** : API officielles et données ouvertes. Aucune
donnée issue de fuites, aucun contournement de restriction d'accès.

Stack : **Next.js (App Router)** + routes API en JavaScript. Déployable sur
**Vercel** en un clic.

![Recherche "octocat" avec résultats — vue graphe](docs/screenshot.png)

## Sources intégrées

| Connecteur | Entrée | Accès |
|---|---|---|
| GitHub | username, email | API officielle |
| Gravatar | email | API officielle |
| HaveIBeenPwned | email | API officielle (clé requise) |
| Certificate Transparency (crt.sh) | domaine | données ouvertes |
| RDAP / WHOIS | domaine | protocole public |
| DNS (Cloudflare DoH) | domaine | public |
| Wayback Machine | domaine | API Internet Archive |
| Shodan InternetDB | domaine | endpoint gratuit sans clé |
| Hacker News | username | API officielle |
| Reddit | username | API publique |
| Wikidata | nom | API officielle |
| Wikipedia | nom | API officielle |
| OpenLibrary | nom | API officielle |
| ORCID | nom | API officielle |
| INPI / RNE (entreprises FR) | nom | open data officiel |
| Présence multi-plateformes | username | API officielles / vrai 404 |

Le connecteur de présence couvre : GitLab, Keybase, Dev.to, Chess.com,
Mastodon, Lichess, npm, Docker Hub, Codewars.

### Graphe interactif + Deep search

L'UI propose une vue **Graphe** (« toile ») en plus de la liste : un canvas
force-directed où le nœud central est la requête, relié aux entités/comptes
découverts, colorés par type. Nœuds déplaçables, molette pour zoomer, fond pour
déplacer ; un clic ouvre un **panneau de détails** avec tous les champs extraits.

La case **Deep search** active une recherche *pivotante* (`lib/deepsearch.js`) :
à partir des résultats (domaine d'un blog, handle découvert…), elle relance des
recherches et étend le graphe. Bornée : profondeur 2, 4 pivots max.

### Connecteurs en sous-processus (holehe, maigret)

Deux connecteurs enveloppent des outils Python installés localement :

- **Holehe** (`email`) — comptes où l'email est enregistré (~120 sites).
- **Maigret** (`username`) — successeur de Sherlock : des centaines de sites,
  avec **extraction de données** (ids, noms, bios), hits confirmés uniquement.

Installation : `pipx install holehe maigret`. Ils **ne tournent pas sur Vercel
serverless** (Python + nombreuses requêtes + durée) : il faut un backend Node
(VPS, Railway, Render…). En leur absence, les connecteurs renvoient simplement
vide et le reste de la recherche fonctionne.

### Pivots vers des outils externes

Beaucoup d'outils OSINT (Epieos, Shodan, VirusTotal, urlscan, Aleph,
OpenCorporates, PhoneInfoga, WhatsMyName…) n'ont pas d'API ouverte ou sont des
services commerciaux/GUI. On ne les appelle pas en douce : l'app affiche des
**pivots** — des liens qui ouvrent l'outil avec la requête déjà saisie. Ouvrir
un lien est légal et ne viole aucune CGU. Voir `lib/pivots.js`.

Exclus volontairement : **h8mail** (interroge des dumps de fuites) et les outils
d'**image/visage** (PimEyes, InVID, Forensically) qui exigent une image, pas du
texte.

### Types d'entrée

`email` · `username` · `domaine` · `téléphone` · `nom` — détectés
automatiquement à partir de la requête (`lib/utils.js`, `classifyQuery`).

### Détection multi-plateformes — zéro faux positif

Le connecteur de présence n'inclut une plateforme que si l'existence d'un compte
y est **confirmable de façon déterministe** (API officielle ou vrai HTTP 404) :
GitLab, Keybase, Dev.to, Chess.com, Mastodon. Les sites qui renvoient `200` même
pour un profil inexistant (TikTok, Telegram, Instagram, Steam, Pinterest…) sont
**volontairement exclus** : on ne peut pas les vérifier sans deviner, et deviner
produit des faux positifs.

### Pourquoi pas Pages Jaunes / Facebook

Non intégrés **par choix de légalité**, pas par limite technique : Pages Jaunes
(Solocal) est protégé par un droit *sui generis* de producteur de base de données
et interdit le scraping dans ses CGU (contentieux réels) ; Facebook a fermé son
API tierce et interdit l'extraction. Un navigateur headless (Puppeteer) ne change
pas le statut juridique : c'est l'extraction automatisée elle-même qui est en
cause. L'équivalent **légal** pour les entreprises/dirigeants français est l'API
INPI / RNE ci-dessus.

### INPI — accès direct (optionnel)

Le connecteur utilise `recherche-entreprises.api.gouv.fr` (open data, sans clé),
alimenté par le RNE de l'INPI. Pour l'API INPI directe (plus détaillée), il faut
un compte sur `registre-national-entreprises.inpi.fr` ; on pourra l'ajouter
derrière une variable d'environnement si besoin.

## Démarrer

```bash
npm install
cp .env.example .env.local   # optionnel : clés API
npm run dev
```

Puis ouvrir http://localhost:3000.

## Clés API (optionnelles)

- `GITHUB_TOKEN` — monte la limite de 60 à 5000 req/h (aucun scope requis).
- `HIBP_API_KEY` — active le connecteur HaveIBeenPwned (API payante).

L'application fonctionne sans aucune clé ; ces connecteurs sont simplement plus
riches ou mieux limités avec une clé.

## Déploiement Vercel

```bash
npm i -g vercel
vercel
```

Ajoutez les variables d'environnement dans le dashboard Vercel si besoin.

## Architecture

```
app/
  page.js              UI de recherche (client)
  api/search/route.js  orchestrateur : classe la requête, lance les connecteurs
lib/
  utils.js             classification d'entrée + fetch avec timeout
  connectors/          un fichier par source, interface { name, kinds, run(parts) }
components/
  ResultCard.js        rendu d'un résultat normalisé
```

**Ajouter une source** : créer `lib/connectors/ma-source.js` exportant `name`,
`kinds` (`email` | `username` | `domain` | `name`) et `run(parts)`, puis
l'ajouter au tableau dans `lib/connectors/index.js`.

## Cadre légal et éthique

Ce projet n'accède qu'à des informations que leurs détenteurs ont rendues
publiques via des interfaces prévues pour cela. Ne l'utilisez que sur des
cibles pour lesquelles vous avez une raison légitime (vos propres comptes, un
audit autorisé, de la recherche). Le harcèlement, le traçage de personnes et le
traitement de données personnelles sans base légale restent interdits, quelle
que soit la source.

Utilisation de claude code pour accélérer le développement.