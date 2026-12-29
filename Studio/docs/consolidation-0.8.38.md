# Consolidation V0.8.38

## Changements

- Routage : tri des candidats par coût minimal et arrêt anticipé des évaluations inutiles. Les obstacles des sites lointains ne définissent plus les limites des couloirs intersites. Les trajets manuels et les contrôles de collision sont conservés.
- Étiquettes : mise en cache des positions calculées. Le changement de zoom, de couleur ou de sélection réutilise les positions lorsque la géométrie reste identique.
- Scripts : validation des plages DHCP FortiGate et RouterOS par rapport aux adresses statiques et virtuelles VRRP. Contrôle du DNS déclaré pour RouterOS. Le dossier de déploiement réutilise le résultat de l'audit et indexe équipements, câbles et sites pour produire les guides.
- Sauvegardes : verrou exclusif Web Locks commun à la sauvegarde automatique et aux transactions de bibliothèque. Les créations, restaurations et imports attendent le résultat avant de fermer leur formulaire. Le contrôle optimiste protège aussi les navigateurs sans Web Locks.
- Documentation : accès intégré dans les onglets, avec redirection des anciennes adresses.

## Mesures locales

| Essai | V0.8.37 | V0.8.38 |
| --- | ---: | ---: |
| Calcul du plan dense de 400 liaisons (100 équipements) | 2 968 ms | 2 558 ms |
| Croisements sur ce même plan | 10 554 | 10 554 |
| Longueur superposée (unités du plan) | 1 025 778 | 1 025 778 |
| 20 changements de présentation, 400 étiquettes (sans/avec cache) | 405 ms | 15 ms |

Les durées sont des échantillons locaux. Le nombre de croisements demeure élevé dans le scénario volontairement dense. Une passe supplémentaire de routage a été évaluée puis écartée en raison du coût de calcul.

## Validation

- 369 tests automatisés réussis, build TypeScript/Vite, lint et audit npm de production réussis (0 vulnérabilité signalée).
- Navigateur : rendu de 520 équipements sur 13 sites, 520 éléments de liaison physiques et logiques. Filtrage d'Agency 2 à 40 équipements et 40 chemins visibles dans le projet local de test.
- Les chemins SVG restent identiques après un cycle de zoom et dézoom. La création d'un projet est persistée au rechargement. Une seconde session obsolète reçoit une alerte et son écriture est refusée.
- Les essais de scripts sont automatisés et déclaratifs. Aucune exécution sur les matériels et versions réelles n'a été effectuée pendant cette version.
- La latence et la mémoire sur téléphone réel restent à mesurer.

## Plan V0.8.39

1. Routage : constituer un jeu de référence versionné avec 48 ports, boucles, agrégats, chemins forcés et agences. Tester l'optimisation locale par groupes de câbles en limitant le budget de calcul. Comparer les croisements, superpositions, détours et conflits.
2. Performances : profiler les transitions physique/logique/multisite, le rendu des ports, les changements d'échelle et les diagnostics sur 500 et 1 000 équipements. Mesurer les temps de réponse et la mémoire en conditions mobiles.
3. Scripts : qualifier les candidats et vérifications avec les versions exactes des équipements disponibles dans un laboratoire autorisé. Tester les réservations DHCP sur les serveurs et autres constructeurs, ainsi que l'ordre de déploiement et les manifestes.
4. Sauvegardes : tester les interruptions, la saturation du stockage et la reprise sur plusieurs navigateurs, y compris les navigateurs dépourvus de Web Locks.
5. Ergonomie : mesurer le nombre de clics pour les modifications simples et groupées. Corriger les parcours qui nécessitent encore trop de navigation, conserver les onglets IDE et la documentation intégrée.

Priorité à la qualité des fonctions présentes.
