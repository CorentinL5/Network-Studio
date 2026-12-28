# Consolidation V0.8.37

## Travaux réalisés

- Routage physique : candidats de trajet proches des obstacles, rejet des détours auto-intersectants et des segments qui reviennent sur eux-mêmes, limitation de l'influence des sites éloignés sur les corridors intersites, recherche de couloirs alternatifs pour les croisements.
- Lisibilité : réduction des étiquettes répétées lorsque le réseau est dense ou que le zoom est faible. Le câble sélectionné reste mis en évidence et les autres sont atténués. Les routes manuelles restent prioritaires.
- Diagnostics : identifiants stables pour ouvrir le réglage de l'équipement, le port, la liaison ou le site concerné. Accès depuis la sortie du projet, le centre de sécurité et les contrôles de préparation. La fiche de liaison permet d'ouvrir chacune de ses extrémités. Les contrôles de préparation signalent qu'une nouvelle vérification est nécessaire après une modification.
- Performances : index des équipements, sites, ports reliés et serveurs RADIUS dans l'audit, réutilisation des résultats d'audit dans la vue sécurité. Les détails et les étiquettes dépendent de seuils de zoom stables.
- Scripts : refus d'une plage DHCP contenant l'adresse statique du serveur Windows/Linux ou le DNS déclaré pour FortiGate et les serveurs. Les étendues DHCP Windows sont créées inactives, avec une procédure d'activation après les contrôles et l'autorisation.
- Sauvegardes : test de reprise après échec de quota, conservation de la version de référence et rejet d'une écriture obsolète. La coordination inter-onglets reste optimiste. Web Locks utilise une API asynchrone, qui devra être intégrée à toutes les opérations de la bibliothèque pour garantir la sérialisation des écritures.
- Les améliorations intermédiaires de la V0.8.36 (documentation IDE par chapitre, défilement du catalogue, logos) sont incluses.

## Mesures de routage

Les mesures avant et après proviennent des mêmes deux topologies synthétiques multisites utilisées pour cette version. Elles diffèrent du jeu de données publié en V0.8.36. Les durées sont des échantillons locaux et peuvent varier avec la charge du système.

| Indicateur | 400 liaisons avant → après | 1 000 liaisons avant → après |
| --- | ---: | ---: |
| Croisements | 2 587 → 2 367 (−8,5 %) | 6 563 → 6 059 (−7,7 %) |
| Longueur superposée (unités du plan) | 70 906 → 70 317 | 187 319 → 171 523 (−8,4 %) |
| Longueur totale (unités du plan) | 489 046 → 481 208 | 1 239 148 → 1 217 092 |
| Temps d'un essai | 1 330 → 1 089 ms | 2 915 → 2 831 ms |
| Conflits bloquants | 0 → 0 | 0 → 0 |

Le test dense de référence présente également 12 413 → 10 554 croisements et 2 957 546 → 1 025 778 unités de longueur superposée. Les croisements restent nombreux dans ces topologies volontairement denses.

## Validation

- 363 tests automatisés réussis. Build et lint réussis. Audit npm de production sans vulnérabilité signalée.
- Navigateur PC : projet synthétique de 520 équipements, 508 câbles physiques et 13 sites chargé ; 520 nœuds et 520 liaisons rendus, dont 12 liens intersites logiques. Filtrage d'une agence de 40 équipements et 39 câbles.
- Stabilité : les 39 chemins SVG de l'agence sont identiques avant et après zoom lors de l'essai.
- Alertes : accès direct au firmware, à la liaison et au port d'extrémité, aux réglages VDOM sur mobile (390 × 844), ainsi que depuis la préparation. Le champ de firmware reçoit le focus.
- Les mesures mémoire et la latence des interactions sur matériel mobile réel n'ont pas été établies. La qualification des configurations sur les versions réelles de matériel reste nécessaire.

## Plan V0.8.38

1. Routage : réduire encore les croisements par une optimisation locale de l'ordre des liaisons et des couloirs denses. Constituer un jeu de référence reproductible avec switches 48 ports, boucles, agrégats, plusieurs sites et routes manuelles. Comparer les croisements, la longueur, les superpositions et le temps de calcul. Maintenir les itinéraires stables au zoom et à la sélection.
2. Performances : profiler le rendu, la mémoire et le worker sur 400 à 1 000 équipements ; limiter les recalculs aux changements utiles. Réduire le volume de diagnostics et de labels rendus simultanément lorsque les mesures le justifient.
3. Scripts : renforcer les essais Cisco, FortiOS, Windows et Linux avec les versions exactes disponibles en laboratoire. Vérifier les dépendances, les fichiers de candidats, les contrôles de recette, les archives et les manifestes.
4. Fiabilité des projets : sérialiser les écritures inter-onglets avec Web Locks quand disponible et préserver les opérations de création/import atomiques. Tester la saturation, les modifications concurrentes, la récupération après échec et les brouillons.
5. Ergonomie : tester les corrections d'alertes avec équipements de plusieurs sites, les éditions groupées, les formulaires guidés/compacts et la navigation mobile. Étendre les cibles précises aux erreurs de génération et aux contrôles de qualification lorsqu'un champ d'origine peut être identifié.

Conserver le design IDE et privilégier la consolidation des fonctions existantes.
