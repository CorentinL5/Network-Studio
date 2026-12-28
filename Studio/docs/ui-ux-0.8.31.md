# Analyse UI/UX et décisions — V0.8.31

## Objectif

Network Studio doit permettre de concevoir un réseau, d'en comprendre les réglages, de contrôler le résultat et de produire les scripts. Les commandes usuelles doivent rester accessibles aussi bien à une personne qui découvre le réseau qu'à un technicien expérimenté.

Cette analyse porte sur l'éditeur existant, ses écrans et ses parcours. Elle ne constitue pas un test utilisateur statistique.

## Constats et corrections

| Constat en V0.8.30 | Conséquence | Correction V0.8.31 |
| --- | --- | --- |
| Les propriétés, les raccourcis et l'éditeur complet se succédaient. | La même action nécessitait plusieurs navigations et ouvrait des onglets redondants. | Configurer ouvre directement l'onglet de l'équipement. Le répertoire regroupe les réglages et offre une recherche. Les propriétés restent disponibles pour les informations et les ports. |
| Le formulaire complet présentait une deuxième barre latérale et un accès rapide séparé. | L'espace utile devenait insuffisant lorsqu'on divisait l'éditeur. | Une barre horizontale regroupe configuration, contrôles, script et aide. Une seule commande permet de changer de rubrique ou de fonction. |
| Les actions de sélection flottaient au-dessus du schéma. | Elles masquaient le câblage, en particulier sur téléphone. | La barre du plan devient contextuelle pour la sélection en cours, sans modifier la taille du plan. |
| Le catalogue affichait Cisco par défaut. | Une recherche FortiGate pouvait ne renvoyer aucun résultat. | Recherche multiconstructeur, filtre de type et constructeur, compteur de résultats et état vide. |
| Enregistrer fermait la configuration. | Le technicien devait rouvrir l'onglet pour poursuivre. | Enregistrement dans le même onglet et Ctrl+S. L'astérisque indique un brouillon ; une modification concurrente incompatible empêche son écrasement. |
| La langue était dans le menu Projet et le thème avait un bouton indépendant. | Les préférences n'étaient pas au même endroit. | Paramètres de l'application avec langue et apparence. Affichage conserve les commandes de disposition. |
| La barre de navigation pouvait réapparaître avec une autre largeur. | La disposition de travail se perdait au rechargement. | Mémorisation locale de l'ouverture et de la largeur du panneau de navigation. |

## Organisation de l'éditeur

- **Navigation principale** : menus Projet, Édition, Affichage, Réseau, Outils et Production ; recherche de commandes ; paramètres de l'application.
- **Panneau droit** : explorateur et catalogue. Il sert à localiser ou ajouter un élément. Il peut être masqué, et sa largeur peut être ajustée.
- **Zone centrale** : plan, configuration par équipement, vérifications et documents. Les onglets se déplacent entre deux groupes redimensionnables, horizontalement ou verticalement.
- **Barre du plan** : commandes adaptées à l'objet sélectionné. Les commandes générales restent disponibles dans les menus.
- **Barre d'état** : inventaire, alertes, zoom et sauvegarde.

Sur un téléphone, les mêmes outils occupent un onglet à la fois. Les commandes essentielles restent utilisables au toucher.

## Parcours à vérifier

| Tâche | Parcours cible |
| --- | --- |
| Modifier le VLAN d'un port | Port → VLAN → Appliquer |
| Éditer plusieurs ports | Switch → Ports groupés → sélection, réglage, application |
| Configurer OSPF, NAT ou DHCP | Équipement → Configurer → fonction → champs nécessaires → Enregistrer |
| Consulter un script de l'équipement | Onglet équipement → Script |
| Modifier l'apparence ou la langue | Paramètres → préférence |
| Travailler avec un plan et un formulaire | Glisser l'onglet dans une zone de division ; ajuster la séparation |

Le nombre d'actions pour une configuration complexe varie selon les données nécessaires.

## V0.8.32 — consolidation à privilégier

- Tester les parcours sur l'ensemble des profils de matériel, en thème clair et sombre, sur des plans de plusieurs agences.
- Normaliser les libellés, les aides et les valeurs par défaut des formulaires techniques.
- Vérifier les interactions clavier, la restauration après réouverture et les conflits entre modifications rapides, brouillons et changements de topologie.
- Mesurer les temps de création d'une petite configuration, de modification groupée et de production du dossier d'un réseau multisite par des utilisateurs débutants et expérimentés. Corriger les parcours les plus longs avant d'élargir les fonctions.
