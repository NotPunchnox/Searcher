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
| Identité (commits & clés) | username | pages publiques GitHub, GitLab, Keybase |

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
GitLab, Keybase, Dev.to, Chess.com, Mastodon, Bluesky, Gitea, Codeberg, Hugging
Face, crates.io, npm, Docker Hub, Duolingo, HackerOne, SourceForge… (24 au total).
Les sites qui renvoient `200` même pour un profil inexistant (TikTok, Telegram,
Instagram, Steam, Pinterest, PyPI, Twitch…) sont
**volontairement exclus** : on ne peut pas les vérifier sans deviner, et deviner
produit des faux positifs.

### Recherche par nom

Les sources nominatives (Wikipedia, Wikidata, OpenLibrary, ORCID, INPI/RNE,
décès INSEE) ne gardent qu'un résultat portant **tous les mots du nom** (ordre et
accents libres), les noms exacts en premier. Le connecteur « Pseudos dérivés du
nom » essaie les pseudos usuels (`prenomnom`, `prenom.nom`, `pnom`…) et ne garde
que les comptes prouvés ; un compte dont le nom affiché correspond passe en
confiance haute.

### Du pseudo au nom et à l'email

Pour un pseudo, le connecteur « Identité (commits & clés) » lit ce que la
personne a elle-même publié :

- l'auteur (`Nom <email>`) de ses commits publics sur GitHub, via les pages
  web et les fichiers `.patch` : pas de jeton nécessaire, pas de quota API
  consommé. Seuls les commits dont le compte est l'unique auteur sont lus, et
  pas les fusions (leur `.patch` contient les commits d'autres personnes) ;
- les identités des clés PGP publiques (`github.com/<pseudo>.gpg`,
  `gitlab.com/<pseudo>.gpg`) ;
- le nom complet des profils GitLab et Keybase.

Le bloc « identité probable » regroupe ensuite ces valeurs avec les noms
affichés de tous les comptes trouvés, et les classe par nombre de sources
concordantes. Un email dont la partie locale reprend un nom trouvé est signalé
comme cohérent. Les adresses `noreply` sont ignorées. Un même pseudo peut
appartenir à plusieurs personnes : une valeur vue sur une seule plateforme
reste « possible » ou « faible ».

### Croisement des sources (score 0–100)

À la fin de chaque recherche (`lib/correlate.js`), chaque résultat reçoit un score
dont **chaque point est justifié** : nom affiché identique au nom recherché, même
photo de profil qu'un autre compte (empreinte perceptuelle dHash via `sharp`,
`lib/avatars.js`), profils qui se citent l'un l'autre, même site web ou email,
même nom affiché sur plusieurs plateformes, ville / employeur fournis en contexte
(filtres → contexte) mentionnés, ou au contraire localisation différente. La vue
**synthèse** classe tous les résultats par score.

Les profils publics des comptes confirmés (bio, site, localisation, liens, preuves
Keybase, comptes vérifiés Gravatar…) sont lus dans la même requête que la
vérification (`lib/profile.js`) ; les identifiants qu'ils révèlent sont proposés
comme **pistes** et relancés automatiquement en deep search.

### Carte, rapport, suivi

- **Carte** : les lieux cités (localisation des profils, lieux de naissance/décès,
  siège des entreprises) sont géocodés via Photon (OpenStreetMap, `lib/geo.js`).
- **Rapport** : export JSON ou rapport imprimable (→ PDF), avec source et date de
  collecte de chaque élément (`lib/report.js`).
- **Suivi** : relancer une même recherche affiche les résultats nouveaux et
  disparus depuis la précédente (stocké dans le navigateur).

### Fichier / image (`/fichier`)

Extraction de métadonnées **dans le navigateur** (le fichier n'est pas envoyé) :
EXIF / GPS / XMP / IPTC des photos (avec carte du lieu de prise de vue), Info et
XMP des PDF, propriétés des documents Office / LibreOffice (auteurs, société,
historique). Une URL publique peut aussi être analysée : le serveur la récupère
via `/api/file`, qui refuse les adresses internes ou privées (protection SSRF).
Recherche inversée d'image vers Google Lens, Bing, Yandex et TinEye, aussi
proposée sur chaque avatar trouvé.

La reconnaissance faciale (identifier une personne à partir de son visage) n'est
volontairement **pas** intégrée : c'est un traitement de données biométriques
(art. 9 RGPD) qui permet de pister des inconnus.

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
- `SEARCHER_CONTACT` — URL ou adresse ajoutée au User-Agent ; Wikimedia limite
  fortement les clients qui ne s'identifient pas.
- `FETCH_CACHE_TTL_MS` (défaut 10 min) et `FETCH_PER_HOST` (défaut 6) — cache des
  réponses et requêtes simultanées par site (`safeFetch`, retry auto sur HTTP 429).

L'application fonctionne sans aucune clé ; ces connecteurs sont simplement plus
riches ou mieux limités avec une clé.

## Déploiement Vercel

```bash
npm i -g vercel
vercel
```

Ajoutez les variables d'environnement dans le dashboard Vercel si besoin.

## Tests

```bash
npm test        # tests unitaires hors ligne (noms, pistes, dHash, score…)
npm run bench   # banc d'essai réel : rappel / précision sur des requêtes de référence
```

Lancer `npm run bench` avant et après la modification d'un connecteur montre si
les résultats s'améliorent ou se dégradent.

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