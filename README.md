# CarLog — Carnet d'entretien (web, mobile-first)

App web simple (React + Vite + TypeScript, sans Tailwind) pour gérer l'entretien d'une ou plusieurs voitures.
Données stockées **en local** (localStorage). Export/Import en JSON, export CSV par véhicule.

## ⚙️ Prérequis
- Node.js 18+
- PNPM, npm ou Yarn

## 🚀 Démarrer en local
```bash
npm install
npm run dev
```
puis ouvre l'URL affichée (par défaut http://localhost:5173).

## 🏗️ Build
```bash
npm run build
npm run preview
```

## ✨ Fonctionnalités
- Multi-véhicules (nom, marque, modèle, plaque, VIN, année, kilométrage)
- Interventions (type, date, kilométrage, coût, notes)
- Raccourcis d'échéance (+15 000 km, +12 mois)
- Export JSON global / Import JSON
- Export CSV par véhicule
- Mobile-first, thème système (clair/sombre)

## 🔒 Données
Tout est stocké **sur l'appareil** via `localStorage`. Pour synchroniser entre appareils, utilise l'export JSON puis import.

## 🧩 Pour aller plus loin
- IndexedDB au lieu de localStorage si tu veux plus de données
- PWA (service worker) et icônes pour installation
- Backend (ex: Symfony API Platform + Postgres) : remplacer `storage.ts` par des appels API
- Ajout de photos/factures (File System Access API + IndexedDB)