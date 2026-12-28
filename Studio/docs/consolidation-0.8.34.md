# Consolidation V0.8.34

## Corrections

- L’ouverture de **Configurer** ferme l’onglet Propriétés. L’accès explicite aux propriétés et aux ports reste disponible. Le mode Compact ou Guidé choisi est conservé lors des accès directs.
- Dans un projet multisite, le calcul des façades et des obstacles est limité au site affiché. Une vue physique jamais ouverte ne prépare plus ses façades. Les indices d’appartenance aux sites et les dépendances des scripts évitent des recherches répétées.
- Le planificateur de câbles réutilise les bornes spatiales et abandonne les trajets candidats dont le coût dépasse déjà le meilleur trajet trouvé. Le calcul conserve les coûts, les points manuels et les contraintes de croisement.
- La préparation DHCP détecte les pools de serveurs dont le service est désactivé. Les contrôles et les dépendances tiennent compte des interfaces actives, des VLAN et des pools déclarés dans le VDOM. L’identification d’un serveur reste distincte d’un test de connectivité réel.
- L’import PNG draw.io lit aussi les modèles compressés. Les données décompressées restent bornées et les documents XML contenant des déclarations d’entités sont rejetés. Les noms importés respectent le format du formulaire d’équipement.
- Une opération de bibliothèque enregistrée avec succès n’entraîne plus une seconde sérialisation complète. Les conflits et sauvegardes illisibles restent protégés.
- Les instructions de navigation de la documentation FR/EN et du README suivent l’éditeur à onglets. Le thème actuel est conservé.

## Validation

- 347 tests automatisés réussis, contrôle TypeScript et build Vite réussis, lint réussi, audit des dépendances de production sans vulnérabilité connue rapportée par npm.
- Scénario de 400 trajets, essai isolé dans le même environnement : 3 204 ms avant, 2 240 ms après (environ 30 %). Les métriques des trajets restent à 11 167 croisements et 800 464 unités de longueur partagée. Les mesures varient avec la charge. L’objectif suivant reste la réduction des croisements eux-mêmes.
- Navigateur desktop et mobile 390 × 844 : projet synthétique de 13 agences et 520 équipements, filtrage d’une agence à 40 équipements, passage de Propriétés à Configurer, onglet de configuration et aperçu du script Cisco. Les 1 039 alertes du scénario proviennent des configurations de test incomplètes ; elles ne sont pas des mesures de pannes de production.
- Import navigateur : un PNG Draw.io compressé avec deux équipements et une liaison a été reconnu depuis le modèle intégré.
- Le build conserve un avertissement sur la taille du bloc principal (environ 249 Ko gzip). La segmentation des blocs reste un objectif de la prochaine consolidation.
- Les configurations générées restent des candidats à contrôler sur les modèles et versions réels. Aucun matériel physique qualifié pendant cette version.

## Plan V0.8.35

1. **Latence de l’éditeur.** Profiler le temps de rendu et de mise à jour des plans physique et logique, notamment 520 équipements sur 13 sites et les switches de 48 ports. Mesurer séparément le routage, la sauvegarde et le rendu. Réduire les recalculs lors de la sélection, du zoom et des changements d’onglets. Cible : interaction ordinaire sans délai perceptible sur PC, et latence mesurée sur téléphone.
2. **Scripts.** Étendre les scénarios de régression de bout en bout avec les projets d’agence (Cisco, FortiGate, Windows/Linux, VLAN, DMZ, VPN et VDOM). Vérifier que les paramètres modifiés produisent uniquement les commandes attendues, que les dépendances restent exactes et que les sorties incomplètes sont bloquées. Contrôler la traçabilité du dossier ZIP.
3. **Parcours quotidien.** Mesurer le temps et le nombre d’actions pour créer un switch, modifier un VLAN et appliquer un lot de ports. Éliminer les navigations redondantes. Vérifier la réouverture des onglets et le comportement lors du passage PC/mobile.
4. **Récupération.** Faire des essais reproductibles avec une sauvegarde interrompue, un stockage saturé, des onglets concurrents, un projet contenant de nombreux sites et un import invalide. Conserver les données existantes et vérifier le retour à l’état précédent.
5. **Recette et documentation.** Tester le même dossier avec deux utilisateurs, débutant et expérimenté. Vérifier les liens FR/EN, le contraste, le clavier et les petits écrans. Qualifier les scripts sur matériel ou lab lorsque les images et environnements sont disponibles.

La V0.8.35 reste une version de consolidation avec l’identité visuelle existante et le même périmètre réseau.
