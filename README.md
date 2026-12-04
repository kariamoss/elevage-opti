# Élevage.opti — Optimiseur Succès, Accouplements & Clonage (Dofus 3.7+)

Application web dédiée à l'optimisation des succès d'élevage des **Dragodindes (66)**, **Muldos (120)** et **Volkornes (120)** selon les règles actualisées de Dofus 3.5 / 3.7+.

## Fonctionnalités clés

- **Cycle continu en 4 phases** (remplaçant les étapes fictives E1–E10) :
  1. **Mon Étable & Import IA/JSON** : gestion des stocks `Fécondes`, `Non fécondes (Enclos)` et `Stériles` + import compatible `dragodinde.fr` et captures d'écran IA.
  2. **Accoupler** : compteurs de croisements en direct (`+1 Cible ♂`, `+1 Cible ♀`, `+1 Échec`), passage automatique des 2 parents en `Stériles`, ajout du bébé en `Non féconde`, validation automatique du succès et recommandations **Optimakina (+20%) / Animakina** adaptées au palier.
  3. **Détruire & Cloner les Stériles** : séparation par génération entre la **liste rouge à détruire/extraire d'abord** (pour ne pas polluer le 50/50) et la **liste verte des paires à cloner** (paires identiques 100% garanties + duos utiles avec sélection en 1 clic de la monture gardée).
  4. **Enclos & Captures** : priorisation des montures non fécondes selon le nombre d'enclos débloqués et suggestions de captures G1 sauvages.
- **Annulation rapide (`Ctrl+Z`)**, sauvegarde automatique locale (`localStorage`) et export/import `.json`.

## Commandes

```bash
npm install
npm run dev      # Serveur de développement local
npm run test     # Suite de tests unitaires (Vitest)
npm run build    # Build de production (dist/)
```
