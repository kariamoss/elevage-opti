<p align="center">
  <sub>Available in English inside the app — switch <strong>FR | EN</strong> in Settings (top right).</sub>
</p>

<p align="center">
  <a href="https://elevage-opti.pages.dev/">
    <img src="public/icon-256.png" alt="Icône Élevage.opti" width="96" height="96" />
  </a>
</p>

<h1 align="center">Élevage.opti</h1>

<p align="center">
  Assistant d'élevage et suivi des succès pour <strong>Dofus 3.7+</strong>, couvrant les <strong>66 Dragodindes</strong>, <strong>120 Muldos</strong> et <strong>120 Volkornes</strong>.
</p>

<p align="center">
  <a href="https://elevage-opti.pages.dev/"><strong>elevage-opti.pages.dev</strong></a>
  ·
  <a href="https://github.com/kariamoss/elevage-opti/issues">Suggestions &amp; bugs</a>
</p>

Pensé pour tourner à côté du jeu, l'outil s'appuie uniquement sur l'état réel de ton étable — montures **fécondes**, **non fécondes** et **stériles** — pour calculer quoi capturer, quoi monter en enclos, quoi accoupler, quoi cloner et quoi extraire, sans perdre de lignées utiles ni gaspiller de Makinas.

---

## Fonctionnalités

### Mode Élevage : la boucle en 4 étapes

1. **Étable & Captures G1** — Suivi du stock par couleur, statut et sexe, édition rapide, sauvegarde/restauration `.json` et import assisté à partir de captures d'écran. L'onglet **Captures G1** identifie les sauvages manquantes classées par priorité (`Urgent`, `Relais G2+`, `À terme`) avec commande `/travel`.
2. **Enclos** — Liste les montures non fécondes réellement utiles à monter en jauges selon ton objectif courant, en isolant les couleurs terminées ou hors focus.
3. **Accoupler** — Planifie les meilleurs croisements selon tes succès manquants et valide chaque essai en un clic (`+1 Cible ♂`, `+1 Cible ♀`, `+1 Échec`). Réajuste automatiquement les accouplements restants dès qu'une naissance tombe et recommande les **Optimakina (+20 %)** et **Animakina** uniquement aux seuils utiles.
4. **Cloner & Extraire** — Sépare clairement les montures à extraire en **Neurones / Ambres / Cornes** (G10, branches terminées, vrais surplus — en vérifiant l'ensemble des croisements aval, alternatives comprises), les stériles conservées en réserve en attente de partenaire, et les meilleures paires à cloner (priorité au 100 % garanti).

En parallèle, trois onglets dédiés restent accessibles à tout moment :
- **Succès** : suivi complet de la progression de `G1` à `G10`.
- **Arbre** : explorateur des lignées et de tous les croisements (y compris les croisements multiples des Muldos et Volkornes), avec possibilité de cibler une couleur précise dans le planner.
- **Guide** : mémo Dofus 3.7+ illustré avec simulateurs interactifs (chances d'accouplement, clonage, paliers carburant `T1–T4`).

Un **Mode Génétons (G9)** permet également d'optimiser le rendement en génétons (boucle `G9 × G9 → G10`, duplication `G9 × G1` et suivi des porteuses, avec estimation en équivalent puissants parchemins).

### Mode Enclos & Timers

Accessible depuis l'en-tête pour suivre plusieurs enclos en parallèle :
- Calcul des paliers de carburant (`80k / 140k / 180k / 200k`) et du temps d'autonomie réel.
- Planificateur de **Sérénité** multi-vagues sur les zones utiles (`−2k → −1`, `0 → +2k`, `−2k → +2k`) avec marge de sécurité configurable.
- Alertes visuelles, sonores et notifications navigateur actives même lorsque tu travailles dans l'onglet Élevage.

### Confort en session de jeu

- **Annulation `Ctrl+Z`** : filet de sécurité sur les actions de stock, d'accouplement, de clonage et d'extraction.
- **Réglages personnalisables** : objectif de génération (`G2` à `G10`), niveau moyen des parents, politique Makina, bonus **Almanax (+20 %)** et sauvetage 50/50 des stériles impaires.
- **Prise en main guidée** : tour interactif sur une étable de démonstration isolée (sans toucher à tes vraies données) et checklist de première boucle.
- **100 % local et sans compte** : toutes les données restent dans ton navigateur (`localStorage`), avec sauvegarde/restauration `.json`.

---

## Lancer l'application en local

Prérequis : [Node.js](https://nodejs.org/).

```bash
npm install
npm run dev      # Serveur de développement (Vite)
npm test         # Suite de tests unitaires (Vitest)
npm run build    # Type-check + build de production dans dist/
```

Sous Windows, après `npm run build`, le lanceur `Elevage.opti.exe` démarre un serveur local sur `http://localhost:5173/` et ouvre directement l'application dans le navigateur.

---

## Suggestions & signalement de bugs

Une idée d'amélioration ou un comportement bizarre ? Ouvre une issue sur [GitHub Issues](https://github.com/kariamoss/elevage-opti/issues).

En cas de bug sur un calcul d'élevage, pense à joindre le **Journal des opérations** (`Réglages → Sauvegarde & Aide → Journal des opérations (debug) → Copier le journal`) ou un export `.json` : ça permet de reproduire exactement la situation.

---

*Site non officiel. Dofus et certaines illustrations sont la propriété d'Ankama Studio.*
