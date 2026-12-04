# Talktime Tracker

[![Tests](https://github.com/RKANOTAI/Talktime-Tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/RKANOTAI/Talktime-Tracker/actions/workflows/ci.yml)

**Compteurs de temps de parole pour OBS Studio · version 0.2.1**

Application locale fonctionnelle : dock OBS, détection par niveaux audio, moteur partagé et overlays transparents. Pour 2 à 16 intervenants avec **une source OBS indépendante par personne**. Aucun logiciel à installer chez l’interlocuteur. Aucun audio enregistré par l’application.

Mise à jour du 4 décembre 2026 : la calibration se termine après 4 secondes même après « Terminer ». Le compte à rebours et le bouton **Annuler** permettent de suivre ou interrompre la mesure. Si la voix est mesurée en premier, un message demande ensuite la mesure du bruit. Les cases de l’overlay changent désormais l’aperçu immédiatement ; **Enregistrer l’overlay** conserve les choix et les applique au stream. Après mise à jour des fichiers, arrêter puis relancer le serveur et recharger le dock. Le dossier `data/` est conservé.

## Télécharger

- [Dernière version prête à lancer](https://github.com/RKANOTAI/Talktime-Tracker/releases/latest) : télécharger le ZIP avec dépendances incluses, puis l’extraire. Node.js reste nécessaire.
- Sources : bouton **Code → Download ZIP**, ou `git clone https://github.com/RKANOTAI/Talktime-Tracker.git`. Le lanceur installe les dépendances au premier démarrage.

![Aperçu du dock et de l’overlay avec des mesures simulées](docs/screenshots/final-dock.png)

## Démarrage Windows

1. Extraire entièrement le ZIP dans un dossier où vous pouvez écrire.
2. Node.js **22 minimum** doit être installé ([site officiel](https://nodejs.org/)).
3. Double-cliquer sur **`LANCER-WINDOWS.cmd`**. La version prête à lancer contient les dépendances ; la version source les installe au premier lancement avec `npm ci`.
4. Le navigateur ouvre **http://127.0.0.1:17890/control**. Garder la console ouverte.
5. Pour découvrir sans OBS : dans une session vide, cliquer sur **Lancer la démonstration**. Les compteurs et l’aperçu évoluent à partir de mesures synthétiques. Avant d’utiliser de vraies voix, cliquer sur **Nouvelle session**.
6. Pour arrêter proprement : `Ctrl+C` dans la console. Fermer uniquement le navigateur laisse le moteur actif.

Ne pas exécuter directement dans l’archive ZIP. Le dossier `data/` est créé au premier lancement ; il contient les réglages, la session courante et les archives. Ne pas supprimer ce dossier pour mettre à jour le programme.

## Connecter OBS et choisir les sources

1. Ouvrir OBS Studio. Dans **Outils → Paramètres du serveur WebSocket**, activer le serveur et son authentification. Port habituel : **4455**. Copier le mot de passe OBS.
2. Dans le dock Talk Time, onglet **Sources & détection**, saisir `ws://127.0.0.1:4455` et le mot de passe, puis **Connecter OBS**. La conservation du mot de passe est facultative.
3. Choisir la source microphone pour Alice et la source audio de l’application distante pour Bob. Personnaliser les noms, couleurs, budgets et ordre, puis enregistrer, à l’arrêt ou en pause.
4. Sous Windows, créer si nécessaire une source **Capture audio d’application** pour Discord/Zoom/Teams. Un mix bureau contenant les deux voix ne permet pas de les séparer. Plusieurs personnes dans une seule source restent indissociables.
5. Utiliser un casque et isoler musique, jeu et notifications. Vérifier les filtres et le fader avant calibration.
6. Pour chaque personne : en pause, **1. Bruit**, rester silencieux 4 s ; **2. Voix**, parler normalement 4 s ; **3. Appliquer**, puis ajuster manuellement si besoin. La suggestion est signalée comme peu fiable si voix et bruit sont trop proches.
7. Revenir à **Session** et cliquer sur **Démarrer**. Le vu-mètre fonctionne aussi en pause lorsque la source émet des mesures OBS.

Source supprimée, inactive ou sans mesure : état « Sans mesure ». Source mutée : aucune parole comptée. Le renommage suit l’UUID OBS lorsque disponible, avec repli sur le nom pour les anciennes versions v5.

## Dock OBS facultatif

Le dock intègre l’interface de contrôle dans OBS pour éviter de changer de fenêtre. Il reste réservé à l’opérateur et n’apparaît pas sur le stream. Vous pouvez conserver le contrôle dans votre navigateur et ignorer cette étape ; seule la source Navigateur contenant l’overlay est nécessaire pour afficher les compteurs.

Pour utiliser ce dock, dans OBS, ouvrir **Docks → Docks de navigateur personnalisés** (le libellé dépend de la langue/version), nommer le dock `Talk Time`, URL :

```text
http://127.0.0.1:17890/control
```

Valider et placer le dock où vous voulez. Il utilise le même moteur que votre navigateur. L’application locale doit rester lancée. Les raccourcis facultatifs Espace/T fonctionnent lorsque la page a le focus ; ils ne sont pas globaux.

## Installer l’overlay dans OBS

Ajouter une source **Navigateur / Browser Source**. Décocher « Fichier local », utiliser cette URL, largeur **1920**, hauteur **1080** :

```text
http://127.0.0.1:17890/overlay
```

Conserver le CSS transparent par défaut d’OBS. L’overlay est placé en bas de son cadre ; recadrer/déplacer la source dans OBS au besoin. Aucun bouton de contrôle ou mot de passe n’apparaît sur cette page.

| Présentation | URL |
| --- | --- |
| Paramètres choisis dans le dock | `http://127.0.0.1:17890/overlay` |
| Compact | `http://127.0.0.1:17890/overlay?layout=compact` |
| Vertical | `http://127.0.0.1:17890/overlay?layout=vertical` |
| Cartes | `http://127.0.0.1:17890/overlay?layout=cards` |
| Barre seule | `http://127.0.0.1:17890/overlay?layout=bar` |
| Compteur Alice uniquement | `http://127.0.0.1:17890/overlay?participant=a` |
| Compteur Bob uniquement | `http://127.0.0.1:17890/overlay?participant=b` |
| Compteur seul, compact | `http://127.0.0.1:17890/overlay?participant=a&layout=compact` |

Pour les personnes ajoutées, utiliser le sélecteur **Compteur séparé** du dock : l’identifiant est intégré à l’URL. Les parts et la barre restent calculées sur tous les intervenants, même si une seule carte est affichée.

Tous les overlays lisent un moteur unique. Recharger, cacher ou multiplier les Browser Sources ne remet rien à zéro. En cas de perte du serveur local, ils figent le dernier état ; l’indicateur de gel est facultatif. Ils ne font aucun chronométrage autonome.

## Utiliser la session

- **Croissant, décroissant, mixte** : sélectionner le mode en pause. Le mode choisit un préréglage d’affichage des temps, puis chaque élément peut être ajusté indépendamment dans l’onglet Overlay.
- **Budgets** : secondes dans les formulaires (300 = 5 minutes, 3600 = 1 heure). Un thème peut recevoir un budget commun ou un budget propre à chaque intervenant. Les budgets des thèmes précédents sont conservés.
- **À zéro** : restant figé, dépassement positif ou pause automatique du thème. Le temps audio brut continue tant que le moteur tourne. Le programme ne coupe jamais le micro.
- **Pause** : arrête toute analyse ; les segments ne traversent pas la pause. La durée de session et du thème exclut les pauses.
- **Nouveau thème** : archive le thème précédent et repart à zéro ; option pour le préparer sans démarrage. **Réinitialiser le thème** conserve l’ancien thème dans le cumul de session et prépare un nouveau thème de même nom.
- **Nouvelle session** : après confirmation, archive la session et remet tous les compteurs à zéro. Ajouter/retirer un intervenant nécessite une session vide. Noms, ordre et couleurs peuvent être modifiés en pause.
- **Corrections** : ajout/retrait de secondes au temps affiché et au budget, avec motif journalisé. Le temps corrigé est borné à zéro. Les intervalles audio ne sont jamais réécrits. Les parts utilisent l’audio brut, sauf option explicite.
- **Parts** : thème, session ou fenêtre temporelle réelle de 1/5/15 minutes. Les pauses consomment du temps dans ces fenêtres. Aucun NaN en l’absence de parole. L’arrondi par plus grands restes totalise 100 %.
- **Alertes** : budget, chevauchement, fréquence d’interruptions potentielles, déséquilibre. Tout peut être désactivé ; chaque type possède son cooldown par personne. Les sons sont désactivés par défaut et ne sont émis que dans le dock après une interaction utilisateur. Éviter de les capturer dans les sources analysées.
- **Automatisation** : enregistrement et/ou stream ; début au premier actif, fin au dernier. Un nouvel enregistrement peut créer une nouvelle session automatique après la précédente. Les commandes manuelles suspendent cette automatisation si la priorité manuelle est activée ; cliquer sur **Réarmer l’automatisation** pour la réactiver. Le traitement d’un budget épuisé conserve la priorité de l’opérateur.
- **Exports automatiques facultatifs** : JSON + CSV dans `data/exports/` à l’arrêt de l’enregistrement ; la fin d’une session crée également une archive consultable dans le dock.

## Ambiance Salon ambré

Un habillage brun espresso, crème et cuivre, pensé pour un fond illustré chaleureux et une discussion à deux caméras. Dans **Overlay → Apparence → Ambiance**, choisir **Salon ambré** : l’aperçu change immédiatement, puis **Enregistrer l’overlay** applique le thème au stream.

Le champ **Titre de l’overlay (Salon, vide = masqué)** permet de définir un titre d’émission ; il est vide par défaut et ne dépend pas du nom du thème de discussion.

Les accents des deux voix, la largeur maximale et la distance du bas sont réglables. Le préréglage utilise 1824 px de large et 26 px de marge basse sur une source 1920 × 1080. Les cartes restent en bas de l’image, avec une indication discrète de parole. Tous les éléments existants restent indépendants.

La variante URL `http://127.0.0.1:17890/overlay?theme=salon` force cette ambiance pour une seule Browser Source. Elle peut être combinée avec `participant=a` ou `layout=compact`. Le thème Classique reste disponible ; les anciens réglages sont conservés à la migration.

Les images de référence utilisées pour le travail graphique ne sont pas incluses dans le dépôt ni dans les archives. Le thème est dessiné en HTML/CSS, sans image de fond ni service externe.

## Personnalisation et profils

L’onglet Overlay permet d’activer séparément noms, deux temps, parts, barre, thème, indicateurs, alertes, silence, simultanéité, interruptions, prises de parole, moyenne, maximum, durée de session et utilisation du budget. Police locale, taille, marge, espacement, alignement, fond, opacité, contour, arrondi, icônes et animations sont réglables. Les chiffres ont une largeur fixe ; le texte « En parole » complète la couleur.

Chaque changement est visible immédiatement dans **Aperçu en direct**. Le message « changements non enregistrés » indique un brouillon ; les Browser Sources du stream gardent leurs réglages enregistrés jusqu’au clic sur **Enregistrer l’overlay**. Ce bouton sauvegarde et diffuse l’apparence à tous les overlays. Pour sauvegarder un profil, enregistrer d’abord l’overlay. Recharger la page abandonne un brouillon non enregistré.

Cinq profils sont fournis pour une installation neuve : **Débat mixte**, **Temps et parts**, **Compte à rebours**, **Barre seule** et **Salon ambré**. Si vous conservez vos profils précédents, le sélecteur Ambiance permet aussi de choisir Salon ambré, puis de sauvegarder un nouveau profil. Le dock peut sauvegarder/charger/supprimer vos profils. Le chargement d’un profil remplace les réglages d’affichage partagés ; les paramètres `layout` et `participant` restent propres à chaque URL.

Les mêmes profils sont livrés dans `profiles/`, et `config.example.json` ne contient aucun secret. Pour préparer une configuration à la main : arrêter le serveur, copier cet exemple vers `data/settings.json`, puis adapter les valeurs. Ne pas remplacer un fichier de réglages en cours d’utilisation.

## Stockage et confidentialité

- Service uniquement sur `127.0.0.1`, avec contrôle de l’hôte et des origines, jeton opérateur généré à chaque lancement, commandes HTTP validées et WebSockets en lecture seule.
- Aucun service externe à l’exécution, aucune télémétrie, aucune transcription, aucun fichier audio enregistré. Internet n’est nécessaire que pour installer Node/dépendances si absents.
- Le mot de passe facultativement mémorisé est dans `data/obs-secret.json`, jamais dans l’overlay, les exports ou les messages de log. C’est un fichier local en clair : le dossier doit rester privé sur le compte Windows. Ne pas partager `data/` ou ses sauvegardes.
- Réglages et session écrits par fichier temporaire, synchronisation disque puis renommage. Sauvegarde périodique toutes les 2 s et après les commandes principales ; fermeture brutale : perte possible des dernières secondes.
- Au redémarrage, choisir **Restaurer en pause** ou **Archiver et repartir**. La période hors application est journalisée comme inconnue, exclue des compteurs. Une démonstration restaurée reste identifiée comme telle ; créer une nouvelle session pour mesurer de vraies voix.
- Informer les personnes de la mesure et de l’affichage.

## Commandes développeur

```powershell
npm.cmd ci --ignore-scripts
npm.cmd run build
npm.cmd test
npm.cmd run simulate
npm.cmd start
```

Sur macOS : Node 22+, puis `npm ci --ignore-scripts`, `npm test`, `npm start` ou `bash start.command`. La capture audio d’application et le rendu OBS macOS restent à valider sur cette plateforme.

Changer de port en PowerShell :

```powershell
$env:PORT = '17895'
npm.cmd start
```

Les URL dock/overlay doivent alors utiliser 17895. Le port du serveur OBS reste indépendant. `DATA_DIR` permet de choisir le dossier de données. Le démarrage échoue proprement si un autre processus utilise le port.

Le projet utilise du JavaScript ESM, sans bundler ni compilation native. `npm run build` vérifie la syntaxe ; les fichiers servis sont déjà exécutables. Architecture : `src/detector.js` détection, `engine.js` calcul central, `intervals.js` opérations temporelles, `obs.js` protocole, `automation.js` automatisation, `store.js` persistance, `server.js` HTTP/WebSocket, `public/` interfaces, `test/` scénarios simulés.

## Précision et validation

Il s’agit d’une **estimation d’activité par seuils**, pas d’une reconnaissance de parole ni d’un VAD sur PCM. Des sons non vocaux peuvent déclencher le détecteur. Les résultats provisoires sont réconciliés lors des confirmations. La cadence nominale OBS est 50 ms ; les fenêtres initiales sont 100 ms avant activation, 300 ms de tolérance et 500 ms avant état inconnu. L’affichage est envoyé toutes les 200 ms. Aucun engagement de précision réelle à la milliseconde.

Les calculs et l’intégration avec un serveur OBS simulé ont été testés : **48 tests automatisés réussis** à la livraison 0.1.1, avec inspection de l’interface dans Chromium. Ces résultats ne constituent pas une mesure de précision acoustique sur des voix réelles. Voir [la validation](docs/VALIDATION.md) et [le protocole de test OBS](docs/TEST-OBS-REEL.md). La calibration de vos sources reste indispensable.

## Références et licence

API vérifiée le 3 décembre 2026 : [protocole OBS WebSocket v5](https://github.com/obsproject/obs-websocket/blob/master/docs/generated/protocol.md), [client obs-websocket-js](https://github.com/obs-websocket-community-projects/obs-websocket-js), [guide capture audio d’application](https://obsproject.com/kb/application-audio-capture-guide), [Browser Source](https://obsproject.com/kb/browser-source). Détails de mesure dans `docs/ARCHITECTURE.md`.

Le code est disponible publiquement sur GitHub. La licence MIT est proposée dans [LICENSE-MIT.proposed.txt](LICENSE-MIT.proposed.txt) et reste à valider par le propriétaire ; elle n’est pas encore accordée pour le code propre à ce projet. Les dépendances gardent leurs propres licences, reprises dans [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
