# État de livraison · 4 décembre 2026

Prototype V1 0.2.1 construit et vérifié sur Windows avec Node.js 26.12.1, npm 11.20.0 et Chromium via Playwright. Runtime annoncé : Node 22 minimum ; les autres versions Node et macOS n’ont pas été exécutées dans cette livraison. Le correctif de calibration du 4 décembre est détaillé dans `CORRECTIF-0.1.1.md`.

## Tests automatisés

**53 tests réussis, 0 échec.** `npm run build` valide la syntaxe des 22 fichiers JavaScript. Le thème Salon ambré ajoute quatre vérifications : migration, paramètres visuels, invariance du comptage et sauvegarde des profils. Sept tests supplémentaires couvrent la calibration après une session terminée, son annulation et ses messages d’échec ; deux d’entre eux échouaient avant le correctif. `npm audit --omit=dev --audit-level=moderate` : **0 vulnérabilité signalée** lors de l’audit du 3 décembre ; les dépendances n’ont pas changé dans le correctif. Elles sont verrouillées par `package-lock.json`. Le client obs-websocket-js dépend de CryptoJS, dont npm signale l’arrêt du développement ; la dépendance est utilisée pour l’authentification standard v5, sans modification de son protocole.

Les tests HTTP/WebSocket nécessitent la possibilité d’ouvrir des connexions locales en boucle locale.

| Groupe | Vérifications réussies |
| --- | --- |
| Temps et parts | A 10 s puis B 30 s, 25/75 %, budgets 290/270 s ; silence 20 s ; chevauchement 5 s ; dépassement 317 s ; zéros et NaN ; arrondis et heures |
| Détection | Pic court ignoré ; attaque/réconciliation ; hystérésis ; pause interne 200 ms en modes strict/tolérant ; multicanal magnitude ; source muette/inconnue ; longue session simulée de 2 h avec pas irréguliers |
| Continuité | Pause/reprise sans segment traversant ; déconnexion 10 s ; timeout borné à la dernière mesure ; couverture partielle distincte du silence ; nouvelle session/thème et cumul |
| Interruptions | Épisode unique ; initiateur/victime déterminés ; prise de tour ; démarrage à 100 ms sans attribution ; union de 3 personnes |
| Alertes | Budget épuisé une fois ; cooldown chevauchement ; alertes désactivées ; arrêt optionnel du thème ; budgets nuls |
| Configuration | Hystérésis et sources distinctes validées ; budget propre au thème préservé lors d’un réglage d’alerte ; rejet de thème invalide sans mutation |
| Corrections / fichiers | Audio brut intact ; correction avant démarrage ; CSV protégé contre formules ; archives et export ; restauration explicite ; fin de session figée |
| Automatisation | Début au premier actif et fin au dernier ; priorité manuelle et réarmement ; nouvelle session automatique au cycle suivant |
| Serveur local | Jeton de contrôle ; hôte et origine ; refus WS hostile ; deux overlays sans double comptage ; WebSockets en lecture seule ; profils validés ; secrets absents de l’état public |
| OBS simulé | Serveur v5 local : Hello/Identify avec challenge/salt ; abonnement incluant 1<<16 ; GetInputList/GetInputMute ; mesures ; mute ; renommage ; suppression ; déconnexion et reconnexion |
| Calibration | Phases bruit/voix ; quantiles ; proposition de seuil ; avertissement si peu de données |
| Démonstration | Refus de mélanger les mesures synthétiques avec une connexion OBS dans la même session |

Simulateur `npm run simulate` : 10 000 ms et 30 000 ms, silence de confirmation 350 ms, durée analysée 40 350 ms, aucun temps inconnu, parts 25/75 %.

## Interface dans Chromium

Version 0.2.0 : thème Salon ambré inspecté à 1920 × 1080 sur une composition à deux caméras. Les cinq dispositions et le compteur individuel ont été vérifiés sans débordement horizontal, ainsi que l’aperçu classique/salon et le masquage indépendant du restant. La vue individuelle a aussi été vérifiée à 420 × 900. Le fond de l’overlay reste transparent. Les captures de référence et les compositions contenant ces images ne sont pas publiées.

Mise à jour 0.1.1 : parcours Voix puis Bruit puis Appliquer vérifié après « Terminer ». L’aperçu dynamique a été contrôlé en décochant Noms : modification immédiate de l’iframe, configuration du stream conservée jusqu’au bouton Enregistrer, puis choix retrouvé après rechargement du dock.

Parcours vérifiés : premier chargement, restauration/archivage du point précédent, lancement de la démonstration, compteurs dynamiques, pause, aperçu synchronisé, désactivation indépendante du temps restant, disposition compacte, cartes/vertical/barre, compteur individuel, chronologie et tableau statistique, sauvegarde des seuils d’alerte, sauvegarde/chargement d’un profil, accès à l’historique, téléchargements JSON et CSV.

Rendu inspecté à 1440 px, 1920 × 1080 pour l’overlay et 420 × 900 pour le dock étroit. Une capture avec `omitBackground` contient un canal RGBA et une valeur alpha 0 au coin supérieur gauche : le HTML fournit bien un fond transparent. Cela ne remplace pas la vérification du compositeur Browser Source dans OBS.

Les écrans de validation utilisent uniquement des mesures synthétiques identifiées. Une requête initiale de favicon renvoyait 404 ; une réponse 204 a été ajoutée. Aucune erreur JavaScript fonctionnelle observée pendant les parcours.

## Couverture fonctionnelle

| Fonction V1 | État livré |
| --- | --- |
| Serveur local, dock, overlays multiples, port configurable | Implémenté, tests serveur et navigateur |
| Croissant / décroissant / mixte, budgets globaux/individuels/thèmes | Implémenté, calculs testés |
| Dépassement, restant à zéro, pause automatique, aucune coupure micro | Implémenté, calculs testés |
| Parts thème/session/1/5/15 min, barre, arrondi total 100 % | Implémenté, calculs testés |
| Statistiques, silence, simultanéité, inconnus, identité N personnes | Implémenté, calculs testés |
| Détection à seuils par personne, strict/tolérant et calibration | Implémenté, tests simulés ; calibration réelle à faire |
| Mute, UUID/renommage, suppression, reconnexion avec backoff | Implémenté et testé contre serveur OBS simulé |
| Interruptions potentielles, prise de tour, déduplication et alertes | Implémenté, heuristique et tests synthétiques |
| Contrôle, thèmes, corrections, confirmation des resets | Implémenté, API et parcours navigateur |
| Départ/arrêt enregistrement et stream, priorité manuelle | Implémenté, automate testé ; vraie chaîne OBS à vérifier |
| Chronologie, événements, archives, JSON/CSV et export automatique | Implémenté ; téléchargements navigateur vérifiés |
| 5 layouts, compteurs séparés, affichages indépendants et profils | Implémenté, inspection Chromium ; OBS à vérifier |
| Persistance atomique, reprise confirmée, secrets séparés | Implémenté, tests de reprise/API |
| Raccourcis facultatifs Espace/T | Implémentés, limités au focus de la page ; pas de raccourcis globaux |
| Plugin natif C++ / vrai VAD PCM / transcription | Hors V1 ; évolution décrite, aucun composant factice livré |

## Limites de validation et d’usage

- **Aucun essai avec de vraies voix dans OBS Studio** : ni bruit de clavier réel, ni effet exact des filtres/faders de votre configuration, ni mesure d’écart face à une référence linguistique. Procédure fournie dans `TEST-OBS-REEL.md`.
- macOS et l’intégration graphique du dock/Browser Source OBS sous Windows restent non vérifiés en application réelle. La capture par application dépend du système et du routage.
- Deux heures simulées vérifient l’absence de dérive des calculs ; elles ne constituent pas un test de charge de 2 h en temps réel avec un grand nombre de segments. Le moteur conserve la session en mémoire et recalcule les statistiques sur les intervalles ; archiver les très longues sessions si les ressources deviennent élevées.
- Résolution nominale des événements OBS 50 ms, latence d’activation/release configurables, affichage toutes les 200 ms. Les transitions peuvent être révisées pendant la confirmation. Aucune précision acoustique réelle annoncée.
- Un seul réglage strict/tolérant pour toute la session ; changer ce choix recalcule les données affichées. Les réglages de détection et d’identité se modifient en pause ; les réglages purement visuels sont modifiables pendant la mesure.
- L’overlay n’émet aucun son. Le son facultatif vient du dock et dépend de l’autorisation audio du navigateur après un clic.
- Le registre brut ne contient jamais de PCM ; on ne peut pas rejouer le son ni recalibrer rétroactivement les seuils sur l’audio.
- Le code est publié sur GitHub ; MIT reste une proposition à valider par le propriétaire. Aucun paquet npm n’est publié.

Conclusion d’acceptation : **prototype fonctionnel prêt à installer et à tester**, validation acoustique et acceptation opérateur encore à effectuer.
