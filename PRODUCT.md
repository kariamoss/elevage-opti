# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Utilisateur unique (outil strictement personnel) : joueur de Dofus 3.7 qui réalise en autonomie ses succès d'élevage (captures G1 et naissances G2 à G10) sur les Dragodindes, Muldos et Volkornes depuis son PC.

## Product Purpose

Piloter de bout en bout l'avancement des succès d'élevage sur Dofus 3.7 (66 Dragodindes, 120 Muldos, 120 Volkornes) sans erreur de tri ni perte de lignées. Le succès se mesure par la réduction du nombre de cycles nécessaires jusqu'à la G10, l'absence de destruction ou de clonage accidentel de montures utiles, et la rapidité de saisie pendant une session de jeu.

## Positioning

Contrairement aux planificateurs classiques comme `dragodinde.fr` (étapes projetées artificielles `E1..E10`, simple case « Fait » sur les accouplements et absence totale de gestion du clonage), **Élevage.opti** travaille directement sur les états réels de l'étable (`Féconde` / `Non féconde` / `Stérile`) :
- comptage en direct de chaque naissance obtenue (`+1 Cible ♂`, `+1 Cible ♀`, `+1 Échec`) avec mise à jour atomique des stocks et des succès ;
- optimiseur dédié aux parents stériles séparant d'abord la liste des montures à détruire/extraire (pour ne pas polluer le tirage 50/50) puis les paires optimales à cloner (priorité aux paires identiques 100 % garanties, puis duos utiles avec reprise de la couleur et du sexe conservés) ;
- moteur de recommandations Makinas calibré sur les pratiques Dofus 3.7 (aucune Makina par défaut sur G2–G4, Optimakina +20 % sur les paliers coûteux, Animakina uniquement sur blocage critique de sexe et jamais en G10).

## Operating Context

- Utilisation locale sur PC en double écran ou en Alt-Tab à côté du client Dofus 3.7.
- Langue : 100 % français, avec terminologie officielle Dofus 3.7 (`Féconde`, `Non féconde`, `Stérile`, `Génétons`, `Optimakina`, `Animakina`, `Neurones`, `Ambres`, `Cornes`).
- Boucle de jeu réelle : 6 enclos max par compte (10 places par enclos), accouplement instantané rendant les deux parents stériles, clonage de 2 stériles de même génération en 1 non féconde (50/50 conservant couleur, sexe et généalogie), extraction à partir de G2, et import rapide de l'étable via JSON / prompt IA sur captures d'écran (compatible `dragodinde.fr`).

## Capabilities and Constraints

- **Fonctionnalités confirmées :** base complète des 306 montures et recettes (incluant les multi-recettes impaires des Muldos et Volkornes), cycle continu en 4 phases (`1. Mon Étable` → `2. Accoupler` → `3. Détruire & Cloner` → `4. Enclos & Captures`), suivi des succès par génération (`G1..G10`), explorateur d'arbre et de recettes, réglages du niveau moyen des parents / enclos / politique Makina / bonus Almanax (+20 %), historique d'annulation `Ctrl+Z`, persistance 100 % locale (`localStorage`) et sauvegarde/restauration `.json`.
- **Contraintes durables :** application locale sans compte ni backend, respect strict des règles Dofus 3.7 (une seule Makina par accouplement, pas d'extraction en G1, G10 terminale pour les succès), usage PC prioritaire.
- **Décisions volontairement non tranchées / hors périmètre actuel :** suivi multi-personnages des succès, prix HDV dynamiques par serveur, OCR local sans LLM externe, usage mobile/tablette.

## Brand Commitments

- Nom du produit : **Élevage.opti**.
- Ton : direct, pragmatique, orienté action rapide en jeu, utilisant le vocabulaire exact des éleveurs Dofus.
- Aucun actif de marque externe (charte, logo imposé) n'est engagé à ce stade.

## Evidence on Hand

- Données vérifiées des 306 montures et de toutes leurs recettes dans `src/data/dragodindes.ts`, `src/data/muldos.ts` et `src/data/volkornes.ts`.
- Suite de tests automatisés Vitest (`src/__tests__/`) couvrant l'intégrité des recettes, les probabilités 3.7, la politique Makina et l'optimiseur de clonage/extraction.
- Règles de jeu vérifiées sur le Guide de l'éleveur (édition octobre 2026 / 3.7) et les retours communautaires Dofus.
- **Absences à ne jamais inventer :** aucune API temps réel de prix HDV, aucune lecture mémoire/paquets du client Dofus, aucun témoignage, client ou métrique communautaire publique (outil personnel).

## Product Principles

1. **La réalité de l'étable avant les projections :** toujours calculer à partir des montures réellement `Fécondes`, `Non fécondes` et `Stériles`, sans étapes fictives multi-tours.
2. **Zéro saisie redondante en session :** chaque clic d'accouplement, de destruction ou de clonage met à jour atomiquement l'étable, les succès et la phase suivante, avec filet de sécurité `Ctrl+Z`.
3. **Protéger les lignées et le budget :** purger les stériles inutiles avant le clonage pour éviter de polluer le 50/50 ; réserver les Makinas aux paliers et blocages où elles sont réellement rentables.
4. **Autonomie locale totale :** fonctionnement instantané en local sans compte ni dépendance serveur, avec portabilité complète via export/import JSON.
