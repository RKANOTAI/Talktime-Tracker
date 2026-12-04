# Moteur, protocole et schéma

## Données OBS vérifiées

Le client `obs-websocket-js/json` 5.0.8 négocie RPC 1. L’abonnement `1 | 2 | 8 | 64 | (1 << 16)` active General, Config, Inputs, Outputs et explicitement InputVolumeMeters. Les requêtes utilisées sont GetInputList, GetInputMute, GetRecordStatus et GetStreamStatus. Aucun appel de modification de volume, de mute ou de source.

`InputVolumeMeters` est annoncé toutes les 50 ms pour les entrées actives. Les mesures reçues portent leur instant local de réception monotone ; il n’y a pas d’horodatage PCM fourni par cet événement.

Dans l’implémentation vérifiée de [Obs_VolumeMeter.cpp](https://github.com/obsproject/obs-websocket/blob/master/src/utils/Obs_VolumeMeter.cpp), chaque canal `inputLevelsMul` contient magnitude après fader/mute, pic après fader/mute, puis pic avant fader. Cette application utilise **l’indice 0**, maximum entre canaux, converti en dBFS avec `20*log10(max(amplitude,1e-6))`. Le code OBS calcule une magnitude liée à la puissance du signal ; le lissage et les traitements de la source justifient une calibration pratique. La réception explicite du mute reste obligatoire avant comptage.

Les filtres/faders peuvent changer les niveaux transmis. L’effet exact de vos filtres et le comportement des sources inactives doivent être vérifiés en situation réelle. Absence de canal ou mesure invalide : pas de faux zéro. Absence prolongée : état inconnu.

Sources primaires : [protocole](https://github.com/obsproject/obs-websocket/blob/master/docs/generated/protocol.md), [gestionnaire des événements](https://github.com/obsproject/obs-websocket/blob/master/src/eventhandler/EventHandler_Inputs.cpp), [implémentation des mesures](https://github.com/obsproject/obs-websocket/blob/master/src/utils/Obs_VolumeMeter.cpp).

## Intervalles et confirmations

Depuis la version 0.1.1, les quatre secondes de calibration et la fraîcheur des vu-mètres utilisent directement l’horloge monotone du processus, indépendamment du chrono de session qui est figé après « Terminer ». La calibration reste donc utilisable avant, en pause ou après une session.

Une horloge injectée (`performance.now` par défaut) définit les coordonnées de session en millisecondes, sans arrondi. Les timers servent à rafraîchir ou à détecter une absence ; aucun compteur n’ajoute un pas fixe.

État : inconnu → silencieux → activation candidate → actif → fin candidate → silencieux. Le mute clôt la parole. L’activation est antidatée au premier échantillon de la candidature lorsque la durée minimale est atteinte. La fin est corrigée au premier échantillon sous le seuil de fermeture après confirmation. Les valeurs sont donc provisoires autour des transitions.

`turns` contient les prises de parole avec les courtes pauses intégrées ; `strictSegments` conserve en parallèle les portions hors de ces pauses. Le choix strict peut être changé en pause et recalcule les statistiques de toute la session à partir de l’autre registre. Une prise conserve son identité malgré une courte pause ; ses portions strictes partagent `turn_id`.

`coverage` ne relie deux mesures que si leur intervalle ne dépasse pas le délai maximal sans mesure. Les fins de parole ne sont jamais prolongées au-delà de la dernière mesure reçue. Le temps entre cette mesure et le prochain affichage est provisoirement inconnu ; il est réconcilié à la prochaine mesure. Sur une déconnexion, aucun temps n’est extrapolé ou rattrapé.

Une pause, un changement de thème ou la fermeture clôt les détecteurs. Une reprise exige des mesures fraîches et une nouvelle confirmation.

## Métriques et identité

`wallMs` : somme des intervalles où l’analyse était lancée, hors pauses. `knownMs` par personne : couverture réelle de ses mesures. `analyzedMs` : intersection des couvertures de toutes les personnes. `unknownMs` global : wallMs moins analyzedMs ; toute personne manquante rend cette durée globalement incomplète.

Le silence global n’est confirmé que dans la couverture complète : `silenceMs = analyzedMs - analyzedUnionMs`. La parole brute individuelle reste disponible même si une autre source manque. Pour vérifier l’identité à 2, utiliser les champs **analyzedSpeechMs** et **analyzedOverlapMs** ; pour N, `analyzedMs = silenceMs + analyzedUnionMs`. Une période partiellement observée ne devient jamais du silence global.

`overlapMs` mesure l’union des moments où au moins deux personnes sont actives (un triple chevauchement n’est compté qu’une fois). Les parts utilisent la somme des durées individuelles, donc les chevauchements bénéficient à chacun. Les pourcentages utilisent la méthode des plus grands restes pour totaliser 100 %.

La durée moyenne et la plus longue prise de parole se basent sur les prises, avec comptage strict ou tolérant selon le réglage. Ce maximum n’est pas limité aux moments où une personne parle seule. Les corrections sont distinctes : `correctedMs=max(0,speechMs+correctionMs)`, restant = budget − correctedMs. Pas de modification des registres audio.

Les fenêtres 1/5/15 minutes sont des intersections temporelles avec la fin de fenêtre réelle. Les pauses font vieillir les segments dans ces fenêtres. Les compteurs d’une session terminée restent figés.

## Interruptions et alertes

L’heuristique compare le début d’une nouvelle prise aux prises déjà actives. Il faut une parole préalable suffisante, un écart dépassant la tolérance de simultanéité, et un chevauchement minimal. L’identifiant déterministe d’une paire de prises évite le double comptage. Des épisodes d’une même paire séparés de moins de `mergeMs` sont réunis. Chaque paire peut être attribuée séparément si plusieurs personnes parlaient déjà ; aucune intention n’est déduite.

Si l’ancienne voix s’arrête et la nouvelle poursuit suffisamment, catégorie `potential_takeover`, sinon `potential_overlap`. Cette classification peut se préciser après la fin des prises. Les chevauchements exports restent les intervalles mesurés distincts de cette classification. Les événements proches de la fenêtre de confirmation peuvent être révisés.

Les alertes de budget sont mémorisées par thème/personne/seuil, les autres respectent leur cooldown par type/personne. Une alerte déjà journalisée reste un événement historique même si une correction opérateur ramène le budget au-dessus du seuil. Désactiver les alertes supprime leur émission.

## Persistance et sécurité

Un seul processus Node sert le dock et tous les overlays. Les WebSockets sont en lecture seule ; les commandes passent par des POST JSON avec jeton dans un en-tête. Le jeton n’est jamais inclus dans les URL, les overlays ou les exports. Le mot de passe OBS est séparé du fichier de réglages. Le contrôle d’origine protège des pages web tierces ; il ne prétend pas isoler le programme d’un processus malveillant déjà exécuté sous le même compte local.

Le serveur écoute uniquement en IPv4 sur 127.0.0.1. Les adresses OBS configurables sont limitées à la boucle locale. Backoff de reconnexion : 500 ms, 1, 2, 4, 8, 16, puis 30 secondes. Un changement de collection de scènes suspend les mesures et les requêtes de rafraîchissement jusqu’à sa fin.

Les fichiers JSON sont écrits via une file sérialisée, un temporaire et un renommage. Pas de base SQLite nécessaire pour cette V1. Le registre d’événements reste en mémoire puis dans les points de reprise/archives. Le dock ne renvoie que les 150 derniers événements et les 300 derniers segments pour l’affichage ; les exports conservent l’ensemble.

Le modèle d’export v1 contient : session_id, started_utc, exported_utc, units, demo, settings (sans secrets), summary, topics, runs, segments, strict_segments, coverage et events. Les événements incluent session_id, topic_id lorsque pertinent, participant_id, related_participant_id, event_type, start_ms, end_ms, duration_ms, utc_timestamp, category/confidence pour les interruptions. Toutes les durées sont en millisecondes, timestamps UTC en ISO 8601. Les temps de segment sont relatifs à la session ; après restauration, la coupure hors application est conservée sur cet axe mais exclue des intervalles analysés.

Le CSV regroupe des lignes `session_summary`, `topic_summary`, `speech_segment`, `strict_segment`, `measurement_coverage`, ainsi que les événements. La colonne `value` des résumés contient leurs métriques JSON. Les textes pouvant être interprétés comme des formules tableur sont échappés.

## Évolutions hors V1

Un véritable VAD nécessite un accès PCM séparé. Une future extension C++ pourrait utiliser les callbacks audio OBS et alimenter un VAD WebRTC ou Silero, puis transmettre les décisions au même moteur d’intervalles. Il faudrait vérifier le thread audio, les horloges, la distribution Windows/macOS et les licences. Aucun VAD PCM ou plugin C++ n’est livré ici. Pas de transcription ni de reconnaissance du locuteur.
