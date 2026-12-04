---
name: Élevage.opti
description: Console opérationnelle sombre haute densité pour l'optimisation des succès d'élevage Dofus 3.7.
colors:
  primary: "#f5b82e"
  surface-canvas: "#0c0d10"
  surface-panel: "#13151a"
  surface-elevated: "#1a1d24"
  border-hairline: "rgba(255, 255, 255, 0.1)"
  surface-selected: "#27272a"
  border-active: "rgba(255, 255, 255, 0.28)"
  text-primary: "#f4f4f5"
  text-secondary: "#a1a1aa"
  semantic-success: "#34d399"
  semantic-danger: "#fb7185"
  semantic-male: "#38bdf8"
  semantic-female: "#f472b6"
  semantic-tier-t3: "#a78bfa"
  semantic-serenity-neg: "#d946ef"
  semantic-serenity-pos: "#e879f9"
  semantic-xp: "#fde047"
typography:
  headline:
    fontFamily: "Public Sans, Segoe UI, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 700
    lineHeight: 1.4
  metric-timer:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "1.5rem" # 24px
    fontWeight: 700
    lineHeight: 1.1
    fontVariantNumeric: "tabular-nums"
  body:
    fontFamily: "Public Sans, Segoe UI, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "0.75rem"
    fontWeight: 700
    lineHeight: 1.2
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface-canvas}"
    rounded: "{rounded.md}"
    padding: "6px 14px"
  button-secondary:
    backgroundColor: "{colors.surface-elevated}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.md}"
    padding: "6px 12px"
  panel-card:
    backgroundColor: "{colors.surface-panel}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.xl}"
    padding: "16px 20px"
---

# Design System: Élevage.opti

## Overview

**Creative North Star: "La Console de Combat Élevage"**

Élevage.opti est une console opérationnelle sombre exclusive, conçue pour fonctionner en fenêtre partagée ou en Alt-Tab à côté du client Dofus 3.7. Toute l'interface privilégie la lisibilité immédiate, le contraste sur fond graphite profond et la séparation nette entre les actions rapides d'enregistrement et les actions destructives protégées.

**Key Characteristics:**
- Rail supérieur unifié regroupant espèces, actions globales, phases et progression `G1–G10` sans scroller.
- Chiffres tabulaires en `JetBrains Mono` pour les compteurs d'essais, ratios `♂/♀` et probabilités.
- Encodage sémantique strict des couleurs : aucune teinte décorative superflue.

## Colors

La palette repose sur un trio de gris graphite neutres pour les plans et sur un accent ambre unique pour l'action principale, complété par des couleurs d'état strictement fonctionnelles.

### Primary
- **Ambre Dofusien** (`#f5b82e`): Réservé exclusivement au bouton d'action principal de la zone active et à l'indicateur de focus clavier.

### Neutral
- **Graphite Profond** (`#0c0d10`): Fond principal de la toile et des sous-blocs internes.
- **Ardoise Console** (`#13151a`): Fond des panneaux de phase, cartes de génération et modales.
- **Acier Élevé** (`#1a1d24`): Fond des boutons secondaires, pastilles de montures et champs d'entrée.
- **Couture Hairline** (`rgba(255, 255, 255, 0.1)`): Bordures 1 px séparant les panneaux sans recourir aux ombres portées.
- **Texte Principal / Secondaire** (`#f4f4f5` / `#a1a1aa`): Hiérarchie de lecture nette à ≥4.5:1 sur fond sombre.

### Named Rules
- **The Single-CTA Amber Rule**: Ambre Dofusien (#f5b82e) est réservé EXCLUSIVEMENT au bouton d'action principal de la zone (ex: "Lancer timer") et au focus clavier. Les états sélectionnés (onglet actif, enclos sélectionné, preset 140k, toggle actif) utilisent un contraste neutre élevé (fond #27272a, texte #f4f4f5, bordure rgba(255,255,255,0.28)).
- **The One-Accent-Per-Card Rule**: Une carte de stat (Amour, XP, Endu, Matu) n'affiche sa couleur sémantique que sur une bordure fine (2px) ou une pastille de 6px. Jamais d'aplats saturés pleine largeur sur les toggles ou sous-blocs.

### View Specification — Enclos & Timers (Affichage progressif)
- Niveau 1 — Monitoring (Toujours visible, lecture < 2s):
  - Rail des 6 enclos avec décompte en direct sur les enclos actifs.
  - Sélecteur de jauges compact.
  - Temps restant en metric-timer (22px), heure de fin estimée et bouton "Lancer / Pause".

- Niveau 2 — Contrôles rapides (1 ligne par paramètre):
  - Un seul slider carburant intégrant les graduations T1–T4 (supprimer la double barre colorée au-dessus du slider).
  - Cible monture / niveau sur une seule ligne sans bloc d'aide permanent.

- Niveau 3 — Détails & Batch (Repliés par défaut dans un accordéon ou popover):
  - Presets chiffrés détaillés et barre "Tous les enclos".
  - Encarts de conseils textuels.
  - Tableaux "Palier (200k max)" et "Paliers XP & rentabilité".

## Typography

**Body Font:** Public Sans (avec repli Segoe UI / system-ui)
**Label/Mono Font:** JetBrains Mono (avec `tabular-nums`)

**Character:** Une paire pragmatique et lisible à petite taille (11–14 px) en fenêtre partagée sur Windows, avec chiffres alignés verticalement.

### Hierarchy
- **Metric Timer** (`700`, `1.5rem`, `1.1`, `JetBrains Mono` `tabular-nums`): Décomptes principaux et heures de fin critiques.
- **Headline** (`700`, `1rem`, `1.4`): Titres de phase et en-têtes de panneaux.
- **Body** (`400–500`, `0.875rem`, `1.5`): Libellés de lignes, boutons principaux, cartes et explications.
- **Label** (`700`, `0.75rem`, `1.2`): Badges `G1–G10`, compteurs `♂/♀`, touches raccourcis `1/2/3`.

## Layout

Conteneur centré élargi (`max-w-[2080px]`) avec échelle racine fluide (`16px` par défaut, `17px` ≥ 1024px, `18px` ≥ 1536px, `19px` ≥ 2200px) et en-tête sticky unifié sur deux rangées. L'explorateur d'arbre passe côte à côte dès `1024px` (`lg:grid-cols-[310px_1fr] xl:grid-cols-[340px_1fr]`).

## Elevation & Depth

Système plat par couches tonales et coutures 1 px (`rgba(255, 255, 255, 0.1)`). Les ombres portées sont réservées exclusivement aux éléments flottants (`SettingsModal`, popover de retour parent et toast `Ctrl+Z`).

## Shapes

Rayons serrés et utilitaires (`4px` pour les micro-badges et touches clavier, `6px` pour les boutons et cartes internes, `8px` pour les panneaux de section). Aucun élément purement ornemental.

## Components

### Buttons
- **Shape:** Légèrement arrondi (`6px` radius).
- **Primary:** Fond Ambre Dofusien, texte Graphite Profond en gras (`700`), padding compact `6px 12px`.
- **Destructive Guard:** Bouton en 2 clics (`ConfirmActionButton`) s'armant en place pendant 4 secondes (`Confirmer` + `Annuler`) pour toute suppression de masse.

### MountBadge
Pastille signature combinant un cercle bicolore diagonal (ou unicolore), le badge `G{n}` monospace, le nom de la monture, la puce `♂`/`♀` et l'étoile `★` si le succès de naissance manque.

## Do's and Don'ts

### Do:
- **Do** isoler chaque action destructive de masse derrière `ConfirmActionButton` et afficher le toast non bloquant `Ctrl+Z`.
- **Do** utiliser `tabular-nums` sur tous les compteurs d'essais et de stocks.

### Don't:
- **Don't** réintroduire de bascule vers un thème clair non maintenu ou de longs paragraphes introductifs en haut des phases.
- **Don't** imbriquer un `<button>` interactif dans un élément `role="checkbox"`.
- **Don't** colorer en ambre les onglets, presets ou toggles sélectionnés (utiliser `surface-selected` + `border-active`).
- **Don't** afficher par défaut les tableaux de paliers, les encarts de conseils ou une double barre carburant au-dessus du slider.