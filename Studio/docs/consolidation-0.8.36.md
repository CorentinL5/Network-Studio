# Consolidation V0.8.36

## Travaux réalisés

- Index spatial des obstacles pour les candidats de routage orthogonal. Les longs segments utilisent une recherche linéaire et les intersections restent vérifiées précisément.
- Jonction des faisceaux calculée à partir des ports reliés. La représentation compacte peut masquer des ports inutilisés sans changer la jonction du faisceau.
- Cisco IOS/IOS XE : exclusion des adresses statiques des interfaces, DNS et VRRP de la plage de baux DHCP.
- Windows Server : les instructions multilignes NPS restent des commentaires PowerShell. Le fichier de procédure Linux utilise aussi des commentaires complets.
- Confirmation de la sauvegarde après écriture, détection des remplacements concurrents observables, avertissement de fermeture si un brouillon de configuration est modifié, évitement des sauvegardes sans modification.
- Explorateur et catalogue permanents à gauche sur ordinateur, redimensionnables. Sur téléphone, un accès permanent dans la barre de menus ouvre la navigation dans une page centrale.

## Validation

| Contrôle | Résultat |
| --- | --- |
| Tests automatisés | 354 réussis |
| Build et lint | Réussis |
| Audit npm des dépendances de production | 0 vulnérabilité signalée |
| Benchmark synthétique 400 liaisons | 2 595 ms avant, 2 199 ms après (un essai) |
| Benchmark synthétique 1 000 liaisons | 250 équipements, 10 sites, 7 325 ms, 0 conflit bloquant |
| Interface | Panneau permanent à gauche vérifié sur PC, accès mobile et bascule catalogue/explorateur vérifiés |
| Bundle principal compressé | 229,29 kB |

Le benchmark à 400 liaisons conserve 11 167 croisements et 800 464 unités de chevauchement. Le test à 1 000 liaisons compte 19 641 coupures de croisement. Ces résultats montrent la limite actuelle sur les réseaux denses. Les durées varient selon la charge de la machine. Une qualification sur matériel réel reste nécessaire. La vérification après écriture détecte un changement visible mais le stockage local ne fournit pas de transaction inter-onglets atomique.

## Plan V0.8.37

1. Routage : expérimenter un ordre de routage tenant compte des sites et de la congestion, avec comparaison des croisements, chevauchements, longueur des chemins et temps de calcul sur les mêmes jeux de test. Vérifier les routes manuelles et la stabilité des faisceaux selon le zoom.
2. Performances : profiler 400 à 1 000 équipements réels dans le navigateur, distinguer le coût du rendu et du worker, mesurer la mémoire et le délai d'interaction. Optimiser les calculs sur les seules zones modifiées.
3. Scripts : étendre les fixtures de validation Cisco, FortiOS, Windows, Linux et les tests d'intégrité des archives. Confronter les sorties aux versions installées sur un laboratoire de qualification disponible.
4. Sauvegardes : renforcer la coordination entre onglets, tester la récupération et les versions après échec de sauvegarde. Examiner la migration vers une écriture sérialisée avec Web Locks sur les navigateurs compatibles.
5. Ergonomie : tester les parcours courts de modification en volume, le panneau permanent et la navigation mobile sur de vrais projets. Corriger les incohérences FR/EN et la documentation.

Conserver le design IDE et consolider les fonctions existantes.
