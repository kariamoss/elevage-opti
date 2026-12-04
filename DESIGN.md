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
    fontSize: "1.5rem"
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

<!-- impeccable:design-map -->
Name: Élevage.opti
Colors: primary: primary #f5b82e; neutral: surface-canvas #0c0d10
Fonts: Public Sans (headline, body); JetBrains Mono (metric-timer, label)
Spacing: xs 4px, sm 8px, md 12px, lg 16px
Radius: sm 4px, md 6px, lg 8px
North Star: "La Console de Combat Élevage"
Don't:
- Don't réintroduire de bascule vers un thème clair non maintenu ou de longs paragraphes introductifs en haut des phases.
- Don't imbriquer un `<button>` interactif dans un élément `role="checkbox"`.
- Don't colorer en ambre les onglets, presets ou toggles sélectionnés (utiliser `surface-selected` + `border-active`).
- Don't afficher par défaut les tableaux de paliers, les encarts de conseils ou une double barre carburant au-dessus du slider.
Do:
- Do isoler chaque action destructive de masse derrière `ConfirmActionButton` et afficher le toast non bloquant `Ctrl+Z`.
- Do utiliser `tabular-nums` sur tous les compteurs d'essais et de stocks.
Full: .impeccable/design-full.md (read a section when you need its detail)
