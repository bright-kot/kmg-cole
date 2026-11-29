# KMG École — notes pour Claude Code

> Dépôt **public** : ne jamais écrire ici de mot de passe, de clé ou de jeton.

## La personne avec qui tu travailles

- La personne écrit en **français** et ne développe pas elle-même : réponds en français simple,
  en étapes numérotées, sans jargon (explique le mot technique quand il est inévitable). Réponses courtes.
- Chaque étape doit être **commitée** (message en français), en notant où on en est.
  Pousser sur `main` quand c'est demandé ou quand une étape est finie et testée.
- Le cahier des charges d'origine est dans `README.md` (PWA de gestion scolaire pour les écoles
  privées de RDC : direction, enseignants, parents ; hors connexion ; multi-écoles ; PDF ; Vitest).
  Il demande de **proposer un plan et attendre sa validation** avant les gros chantiers.

## Où en est le projet (novembre 2026)

Le plan en 5 étapes est **terminé** :
1. Connexion par rôle (direction / enseignant / parent).
2. Direction : années, classes (niveau, section), cours, élèves, inscriptions, comptes.
3. Notes : saisie enseignant hors connexion, moyennes, pourcentages, classement, clôture des
   périodes par la direction.
4. Paiements : frais par classe et tranche (CDF/USD), encaissement hors connexion, reçu PDF,
   annulation avec motif, impayés, rappels aux parents.
5. Espace parent : notes, place, bulletin PDF, frais payés/restants, reçus, rappels (marquer lu).

Ensuite : sortie de Lovable, site en ligne, APK Android (voir plus bas), bouton « œil » et
« Mot de passe oublié ? ».

**Prochain chantier demandé : le design.** L'interface est jugée trop sobre ; la demande : des
**images en arrière-plan sur certaines pages**. Question posée, réponse en attente :
style (photos réelles d'écoles de RDC / illustrations / motifs wax) et pages (connexion seule /
connexion + accueils / bandeau sur toutes les pages). Peut-être avec ses propres photos.
Garder les images légères (WebP compressé) : connexion lente en RDC et APK à garder petit.
**Faire des captures d'écran** (navigateur headless) pour vérifier le rendu, et les montrer.

## Architecture

- **TanStack Start** (React 19, Vite 8, TypeScript strict, Tailwind 4), routes par fichiers dans
  `src/routes/` (`routeTree.gen.ts` est généré : ne pas l'éditer à la main ; il doit garder le
  bloc `declare module '@tanstack/react-start'` à la fin).
- **Supabase** : PostgreSQL + Auth (mots de passe hachés) + RLS. Le navigateur parle directement
  à Supabase avec la clé publique ; la sécurité est dans les **policies RLS et les triggers**.
- **Fonctions serveur** (`src/lib/accounts.functions.ts`) : création de comptes enseignant/parent
  et changement de mot de passe, avec la clé secrète, côté serveur seulement.
- **Hors connexion** : `src/lib/offline.ts` (cache IndexedDB des lectures + file d'attente des
  écritures idempotentes : notes, paiements, rappels), logique pure dans `src/lib/outbox-core.ts`.
- **Calculs purs et testés** : `src/lib/grades.ts` (périodes P1, P2, EX1, P3, P4, EX2 ; examen =
  double du maximum ; classement), `src/lib/fees.ts` (CDF et USD jamais convertis, paiements
  annulés ignorés), `src/lib/pdf.ts` (jsPDF ; `pdfSafe` remplace l'espace fine de « 25 000 FC »
  que la police du PDF imprimait « 25/000 »).
- Identifiants : la direction se connecte par e-mail ; enseignants et parents par numéro de
  téléphone, transformé en adresse interne `t243…@tel.kmg-ecole.app` (`src/lib/auth-ids.ts`).
- Pages principales : `src/routes/index.tsx` (connexion, création d'école),
  `direction/` (index, classes, eleves, comptes, notes, paiements),
  `enseignant/` (index, notes.$subjectId), `parent/` (index, enfant.$studentId),
  `nouveau-mot-de-passe.tsx`.

## Base de données

- Migrations dans `supabase/migrations/` (appliquées sur la vraie base, dans l'ordre) :
  `20261128000000_kmg_ecole_schema.sql`, `20261129000000_securite_et_evolutions.sql`,
  `20261129120000_recu_sans_trou.sql`. L'historique est tenu dans
  `supabase_migrations.schema_migrations` (compatible `supabase db push`).
- Règles importantes : une école ne voit jamais les données d'une autre (testé) ; un paiement ne
  se supprime ni ne se modifie (seulement annulé, avec motif, une fois) ; une période clôturée
  refuse les notes ; la saisie hors connexion la plus récente gagne (`client_updated_at`) ; un
  paiement renvoyé (même id) ne consomme pas de numéro de reçu ; le parent ne peut que marquer
  un rappel comme lu.
- Tests de la base sur un vrai Postgres en mémoire : `src/test/db/` (PGlite + vraies migrations).
- Nouvelle migration = nouveau fichier (ne jamais modifier une migration déjà appliquée), testée
  avec `npm test`, puis appliquée sur la vraie base.

## Environnements (aucune valeur secrète ici)

- **Supabase** : projet « KMG école », ref `victbdfseforrogddtoz` (eu-west-1). Auth : site URL
  `https://kmg-ecole.vercel.app` + redirections autorisées vers ce site et `localhost:5173`.
  E-mails : SMTP par défaut de Supabase, qui n'envoie qu'aux membres de l'équipe → pour les
  autres écoles, configurer un SMTP (Brevo, Resend…). C'est à faire.
- **Vercel** : projet `kmg-ecole`, site **https://kmg-ecole.vercel.app**. Variables réglées sur
  Vercel. Déployé jusqu'ici **par l'API** (envoi des fichiers suivis par git), **pas** relié à
  GitHub : un push ne redéploie pas. Le relier au dépôt serait plus simple.
- **Variables d'environnement** (fichier `.env` local, jamais commité) :
  `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_PROJECT_ID`,
  `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_PROJECT_ID` (publiques) et
  `SUPABASE_SERVICE_ROLE_KEY` (**secrète**, serveur uniquement, jamais en `VITE_`).
  Pour administrer : un jeton Supabase personnel (`sbp_…`) et un jeton Vercel (`vcp_…`),
  à demander si besoin.
- **Jetons temporaires** donnés pendant le travail (Supabase, GitHub, Vercel) : gardés actifs
  volontairement tant qu'on travaille. **Rappeler de les supprimer à la fin.**

## Application Android (APK)

- L'APK **contient toute l'interface** (Capacitor) : `npm run build:mobile` pré-rend
  l'application en une page (`dist/client`, sans Nitro ni service worker) ; dans l'APK,
  `src/lib/mobile.ts` envoie les appels `/_serverFn/` vers `https://kmg-ecole.vercel.app`.
  Le serveur accepte l'origine de l'app `https://localhost` et seulement elle
  (`src/lib/app-origins.ts`, CORS + CSRF dans `src/start.ts`).
- Construit par **GitHub Actions** : `.github/workflows/android.yml` (lancé à la main :
  onglet Actions → « APK Android » → Run workflow). Tests, build:mobile, `cap add android`
  (Capacitor 7.4.2, ajouté seulement dans la CI), `scripts/android-assets.sh` (icônes, écran de
  démarrage, `versionCode` = numéro du run), Gradle, signature. L'APK est dans les artefacts.
- `capacitor.config.json` : appId `cd.kmg.ecole`. Signature avec la clé de l'école (secrets
  GitHub `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`,
  `ANDROID_KEY_PASSWORD` ; `VITE_SUPABASE_*` aussi en secrets). La clé est conservée hors du dépôt
  (zip « KMG-Ecole-cle-de-signature-A-GARDER »). Toujours signer avec cette même clé, sinon les
  mises à jour ne s'installent pas par-dessus.
- Dernière version livrée : **1.0.2**. Installée sur le téléphone ; elle s'ouvre bien.
- Ancien essai : APK « TWA » lié au site (package `app.vercel.kmg_ecole.twa`,
  `public/.well-known/assetlinks.json`). Abandonné : la demande est d'avoir l'interface dans l'APK.

## Données dans la vraie base

- « École d'essai KMG » : comptes de démonstration direction / enseignant / parent, classe 6e A,
  5 élèves, notes, frais, paiements (identifiants donnés dans la conversation, pas notés ici).
- « Tingintingi » : l'école créée directement depuis l'application (le compte direction de la personne).
  Ne pas supprimer.

## Commandes

```sh
npm install
npm run dev            # http://localhost:5173
npm test               # Vitest (70 tests, dont la base PGlite)
npm run typecheck      # tsc --noEmit
npm run lint
npm run build          # site (Nitro ; preset Vercel détecté sur Vercel)
npm run build:mobile   # interface pour l'APK (dist/client)
```

## Pièges connus

- `tsconfig` strict avec `exactOptionalPropertyTypes` et `noPropertyAccessFromIndexSignature` :
  écrire `obj["cle"]` pour les index, ne pas passer `undefined` à une propriété optionnelle.
- Prettier reformate les imports : vérifier après un remplacement automatique.
- Journaux Supabase : `GET /v1/projects/{ref}/analytics/endpoints/logs`, table `logs`
  (l'ancien `logs.all` a été supprimé).
- Sur le téléphone (Termux + proot), il fallait `npm run termux` après
  `npm install`, `maxWorkers: 2` pour Vitest, et le CLI Supabase ne marche pas. Sans objet dans
  un environnement Linux normal.
