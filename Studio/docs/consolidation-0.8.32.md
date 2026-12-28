# Consolidation V0.8.32

## Parcours et formulaires

- Contrôle commun des nombres entiers et bornes dans les réglages Cisco et FortiGate, les services, les assistants et la simulation.
- Édition groupée avec sélection explicite du VLAN et détection d'un changement du nombre de ports.
- Détection des conflits de configuration entre onglets. Fusion des modifications indépendantes, conservation de la géométrie et des profils physiques.
- Validation et enregistrement explicite des sites, avec annulation possible.
- Création de liaison limitée aux ports disponibles, aperçu du trunk et confirmation après création.
- Formulaires adaptés à la largeur du document central, sur PC, en division étroite et sur mobile.

## Charge et vérifications

Le projet synthétique reproductible comporte 13 agences, 520 équipements, 507 liaisons physiques et 12 liens VPN. Les tests vérifient les vues logique et multisite, le filtrage, l'export SVG, l'aller-retour JSON et l'indexation des ports. La vue physique est montée à sa première ouverture et seuls les équipements du site sélectionné sont transmis à l'éditeur.

Validation navigateur sur PC (1280 × 720) et mobile (390 × 844) : import JSON, vue d'ensemble des 13 agences, ouverture d'une agence de 40 équipements et 39 liaisons, création d'un trunk sur les VLAN 1, 10 et 70, rejet d'un CIDR 33 et retour à 16 après annulation. Les alertes du scénario correspondent aux configurations volontairement incomplètes du projet synthétique.

340 tests automatisés réussis. Les configurations générées restent à valider sur matériel ou lab qualifié. Les essais interactifs couvrent les parcours ci-dessus, avec un site physique à la fois sur le grand projet.
