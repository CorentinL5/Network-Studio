# Consolidation V0.8.39

## Changements

- Routage : optimisation locale déterministe des 128 câbles automatiques les plus congestionnés. Le déplacement des segments conserve les extrémités, les obstacles et les chemins manuels. Les candidats qui se croisent eux-mêmes, se retracent ou augmentent les croisements et superpositions sont rejetés.
- Rendu : faceplates mémorisées, numéros de ports compacts rendus sans élément DOM supplémentaire, grilles et formes SVG conservées. Les équipements physiques ne sont construits qu'au premier accès à leur vue. Les sites secondaires sont initialement repliés dans les grands projets et restent accessibles dans l'explorateur.
- Diagnostics : réutilisation de l'audit lors des déplacements et des modifications des trajectoires. Le centre de sécurité utilise le même résultat et filtre les alertes par identifiant de site, d'équipement ou de liaison. Les alertes globales restent accessibles.
- Scripts : blocage des plages DHCP Cisco entièrement occupées par les exclusions statiques, DNS ou VRRP. Calcul de l'ordre de déploiement par vagues de dépendances, avec conservation des cycles non résolus et des étapes déterministes.
- Persistance : état de sauvegarde cohérent avec la dernière révision écrite. Vérification du contrôle optimiste en l'absence de Web Locks et en cas d'interruption.

## Mesures locales

| Indicateur | V0.8.38 | V0.8.39 |
| --- | ---: | ---: |
| Croisements, plan de référence 400 câbles | 10 554 | 10 534 |
| Longueur superposée, même plan (unités) | 1 025 778 | 1 009 416 |
| 10 audits d'un projet de 1 000 équipements déplacés (sans / avec cache) | 76 ms | 55 ms |

Un essai distinct du calcul de routage de 999 liaisons pour 1 000 équipements sur 25 sites a terminé en 1,13 s sans conflit. Cette topologie synthétique est moins dense que le scénario à 400 câbles. Les durées varient avec la charge. L'optimisation supplémentaire est bornée pour éviter une hausse importante du coût de calcul.

## Validation

- 375 tests automatisés réussis. Build TypeScript/Vite, lint et audit npm de production réussis (0 vulnérabilité signalée).
- Le projet synthétique de 1 000 équipements, 975 liaisons physiques et 24 VPN intersites s'importe et se sauvegarde. La vue multisite affiche les 25 sites et les 24 VPN.
- La vue physique complète affiche 1 000 équipements et 999 chemins. Son premier rendu dans le navigateur local a dépassé le délai de réponse de l'outil d'inspection, puis s'est terminé. La réduction du délai d'affichage initial reste une priorité.
- Agency 25 : 40 équipements, 39 chemins physiques stables après zoom/dézoom. L'audit filtré affiche 79 alertes sur 1 999 globales. La vue logique à 390 × 844 affiche 40 équipements et un site distant sans débordement horizontal.
- Les essais sur versions réelles des équipements et la mesure de la mémoire sur téléphone réel restent à effectuer.

## Plan V0.8.40

1. Réduire les délais de rendu initial et les coûts mémoire des vues physiques sur 500 à 1 000 équipements. Profiler précisément les ports, les changements de vue, les événements de mesure et les workers.
2. Améliorer la répartition des câbles proches des switches 48 ports et la sélection individuelle des branches. Mesurer les croisements et la longueur sur les fixtures actuelles, puis sur des schémas d'agence représentatifs.
3. Vérifier les scripts Cisco, FortiOS, RouterOS, Windows et Linux à l'aide de versions disponibles et de résultats de laboratoire autorisés. Contrôler les exclusions DHCP, les dépendances, les fichiers de candidats et les manifestes.
4. Tester les opérations fréquentes sur mobile et PC (VLAN, trunk, ports en masse, alertes et préparation). Réduire les clics superflus avec les menus et onglets existants.
5. Contrôler les reprises de sauvegarde, les sauvegardes chiffrées, les gros imports et les navigateurs mobiles. Mesurer les temps sans masquer les résultats non qualifiés.

Conserver le style IDE et les fonctionnalités existantes.
