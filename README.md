# Élevage.opti

Assistant d'élevage et suivi des succès pour **Dofus 3.7+**, couvrant les **66 Dragodindes**, **120 Muldos** et **120 Volkornes**.

Pensé pour tourner à côté du jeu, l'outil s'appuie uniquement sur l'état réel de l'étable — les montures **fécondes**, **non fécondes** et **stériles** — pour indiquer quoi accoupler, quoi cloner, quoi détruire et quoi capturer, sans perdre de lignées ni gaspiller de Makinas.

---

## Fonctionnalités

### Mode Élevage : la boucle en 4 temps

1. **Étable** — Renseigner les stocks par génération et par sexe, importer une sauvegarde (`dragodinde.fr` ou `.json`), ou passer par l'import assisté à partir d'une capture d'écran.
2. **Accoupler** — Enchaîner les croisements recommandés en un clic (`+1 Cible ♂`, `+1 Cible ♀`, `+1 Échec`). À chaque clic, les deux parents passent en stériles, le bébé rejoint les non fécondes et le succès correspondant est coché. Des recommandations **Optimakina (+20 %)** et **Animakina** s'affichent selon le palier et les réglages.
3. **Cloner** — Nettoyer d'abord les stériles inutiles (liste rouge à extraire ou relâcher pour ne pas fausser le 50/50), puis cloner les meilleures paires (paires identiques garanties à 100 %, ou duos utiles avec choix de la monture à conserver).
4. **Enclos** — Prioriser les montures non fécondes à monter en maturité/amour/endurance selon le nombre d'enclos débloqués, et repérer rapidement les captures G1 sauvages manquantes.

En parallèle, deux onglets dédiés restent accessibles à tout moment :
- **Succès** : vue globale de la progression par génération (`G1` à `G10`).
- **Arbre** : explorateur des lignées et de toutes les recettes (y compris les recettes multiples des Muldos et Volkornes).

### Mode Enclos & Timers

Basculer vers **Enclos & Timers** depuis l'en-tête permet de suivre les jauges d'enclos en cours et de recevoir une alerte visuelle et sonore dès qu'un timer arrive à terme — même depuis le mode Élevage.

### Confort en session de jeu

- **Filet de sécurité `Ctrl+Z`** : annuler la dernière action à tout moment en cas de clic trop rapide.
- **Réglages adaptés à l'avancée** : nombre d'enclos, niveau moyen des parents, stratégie Makina, cible prioritaire et bonus **Almanax (+20 %)**.
- **100 % local et sans compte** : les données restent enregistrées dans le navigateur, avec export/import `.json` pour les sauvegardes.
- **Tutoriel interactif** : tester la prise en main sur des données de démonstration sans écraser l'étable actuelle.

---

## Lancer l'application en local

Prérequis : [Node.js](https://nodejs.org/).

```bash
npm install
npm run dev      # Serveur de développement
npm run test     # Lancer la suite de tests (Vitest)
npm run build    # Générer le build de production dans dist/
```

Sous Windows, après un `npm run build`, le lanceur `Elevage.opti.exe` permet aussi de démarrer un serveur local sur `http://localhost:5173/` et d'ouvrir l'application directement dans le navigateur.
