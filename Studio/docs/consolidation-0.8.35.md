# Consolidation V0.8.35

## Travaux réalisés

- Chargement différé de cinq outils secondaires. Vérification des scripts différée et résultat réutilisé tant que la topologie validée reste identique.
- Récupération du projet en une lecture, sauvegarde transactionnelle des créations et imports, protection des brouillons lors des changements de projet.
- Mémoïsation de la géométrie des câbles et filtrage des obstacles éloignés. Prise en compte du dégagement des connecteurs dans la zone de routage.
- Détection des noms de fichiers dupliqués dans les archives de configuration, prise en compte des dépendances de routage et DNS/DHCP dans les VDOM pris en charge.
- Conservation de l'interface et des fonctions existantes.

## Validation

| Contrôle | Résultat |
| --- | --- |
| Tests automatisés | 350 réussis |
| Build et lint | Réussis |
| Audit npm des dépendances de production | 0 vulnérabilité signalée |
| Bundle principal compressé | 249,18 → 229,11 kB (−8 %) |
| Essai éditeur PC | Projet synthétique de 13 sites, 520 équipements, 508 câbles ; protection d'un brouillon lors d'un changement de projet |
| Essai mobile | 390 × 844, aperçu de configuration rapide de switch 24 ports sans débordement horizontal |
| Stabilité du tracé | 5 chemins SVG identiques avant et après zoom |

Le benchmark de routage conserve les mêmes scores de croisements et de chevauchements que la référence. Les durées varient selon la charge de la machine, donc aucun gain de vitesse de routage chiffré n'est établi. Les scripts restent à qualifier sur les versions réelles des équipements avant production.

## Plan V0.8.36

1. Routage : mesurer les topologies de 400 à 1 000 équipements et réduire les croisements et chevauchements par site, tout en préservant les tracés manuels et la stabilité au zoom et à la sélection. Comparer les temps et scores sur des entrées identiques.
2. Performances : profiler le worker de routage, la mémoire et le rendu React sur PC et mobile. Réduire encore le chargement initial et les recalculs inutiles.
3. Scripts : renforcer les cas de régression Cisco, FortiOS, Windows et Linux, le manifeste ZIP et les dépendances multisites. Comparer les commandes sur des versions précises en laboratoire lorsque les équipements sont disponibles.
4. Fiabilité des projets : tester les sauvegardes interrompues, le stockage saturé, la restauration et les accès concurrents entre onglets.
5. Ergonomie : mesurer les parcours d'édition rapide et groupée, vérifier les formulaires et les onglets aux dimensions mobiles, corriger la documentation FR/EN existante.

Objectif : consolider les fonctions existantes, conserver le design IDE et éviter les régressions.
