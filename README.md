# KMG École

Crée un projet « KMG École » : une application web progressive (PWA) en français pour la gestion de la scolarité dans les écoles privées de RDC. Stack : React + Vite + TypeScript + Tailwind, backend Node/Express, base de données PostgreSQL (ou SQLite pour le MVP).



Trois rôles avec connexion séparée :

1. Direction : gestion des élèves, classes et années scolaires ; définition des frais par classe et par tranche ; enregistrement des paiements avec reçu PDF ; liste des impayés ; envoi de rappels aux parents.

2. Enseignants : saisie des notes par classe, cours et période ; calcul automatique des moyennes, pourcentages et classement.

3. Parents : consultation (lecture seule) des notes, du bulletin, des frais payés et restants de leurs enfants.



Exigences : fonctionnement hors connexion avec synchronisation (la connexion est instable), interface utilisable sur petit téléphone, export du bulletin en PDF, architecture multi-écoles (une base, plusieurs écoles isolées), mots de passe hachés, aucune clé secrète dans le code, tests Vitest.



Commence par proposer un plan en étapes et le schéma de la base de données, puis attends ma validation avant de coder.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/637a7702-b2b0-4225-b5e9-0d78f1b4daf0).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
