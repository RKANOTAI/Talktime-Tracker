# Correctif 0.1.1 · 4 décembre 2026

## Problème reproduit

Après « Terminer », le chrono de session est figé pour garder les statistiques stables. La calibration utilisait ce même chrono pour ses quatre secondes : elle restait donc en mesure indéfiniment, avec Bruit et Voix désactivés et sans proposition à appliquer.

## Correction

La calibration et l’expiration des vu-mètres utilisent désormais l’horloge monotone du processus, indépendante de la durée de session. Le moteur de comptage reste figé après la fin de session. La calibration se clôture aussi sans aucune mesure audio : elle affiche une erreur lisible et libère les commandes.

Le dock affiche le nombre de secondes restantes, propose **Annuler** pendant une mesure, explique l’étape suivante si seule la voix ou seul le bruit a été mesuré, et n’affiche plus une ancienne proposition pendant une nouvelle mesure.

## Aperçu dynamique demandé

Les cases « Éléments visibles » ainsi que les réglages d’apparence mettent à jour l’iframe d’aperçu dès la saisie. Le bouton **Enregistrer l’overlay** sauvegarde ensuite les valeurs et les diffuse aux Browser Sources du stream. Le brouillon reste local à l’aperçu grâce à un message limité à son iframe et à la même origine ; aucun changement du moteur ou de la configuration persistée avant enregistrement.

## Validation

Deux tests reproduisaient le blocage de fin de session et le défaut d’expiration d’un vu-mètre après remise à zéro ; ils échouaient avant correction et réussissent après. Sept tests de régression couvrent ces deux cas, les deux phases après fin de session, l’absence d’audio, le compte à rebours après reset, l’annulation après déconnexion et l’invalidation d’une ancienne proposition.

Suite complète : **48 tests réussis, zéro échec**. Syntaxe : **20 fichiers JavaScript vérifiés**. Les essais utilisent des niveaux audio simulés ; la précision de détection sur les voix réelles reste à vérifier par l’opérateur.

Dans Chromium, une session terminée est restée figée pendant les mesures Voix et Bruit : leur compte à rebours a fini, les commandes ont été libérées, la proposition -45 / -50 dBFS est apparue et **Appliquer** a fonctionné. Pour l’overlay, décocher Noms a supprimé les noms de l’aperçu tout en laissant la configuration du stream inchangée ; après **Enregistrer l’overlay**, le changement a été diffusé et retrouvé après rechargement du dock.

## Installer

Télécharger la [version 0.1.1](https://github.com/RKANOTAI/Talktime-Tracker/releases/tag/v0.1.1), arrêter le serveur avec `Ctrl+C`, remplacer les fichiers du programme et conserver le dossier `data/`. Relancer `LANCER-WINDOWS.cmd`, recharger le dock puis reconnecter OBS si nécessaire.

La version de `/health` passe à 0.1.1.
