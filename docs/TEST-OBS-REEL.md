# Validation réelle OBS à effectuer

Statut au 3 décembre 2026 : **non effectuée**. Aucun taux d’erreur réel n’est annoncé. Les tests simulés vérifient le calcul, pas la séparation acoustique des voix ni le rendu dans OBS.

## Préparation

1. Lancer l’application et OBS Studio sous Windows. Noter version OBS, version WebSocket et fréquence de sortie vidéo.
2. Créer deux sources audio distinctes ; utiliser un casque et désactiver les captures de bureau redondantes. Vérifier que la source de chaque personne ne contient pas l’autre voix.
3. Ajouter le dock `/control` et la source Navigateur `/overlay` en 1920 × 1080. Vérifier visuellement la transparence et les compteurs, puis tester `?participant=a` et `?participant=b` simultanément.
4. Calibrer bruit et voix, documenter les seuils, filtres, faders et latences de votre routage audio. Prévenir les participants.

## Protocole reproductible

Pour une référence connue, utiliser deux fichiers audio distincts ou deux pistes séparées contenant des plages de voix repérées. Importer chaque fichier dans sa propre source Média OBS. Conserver les voix de référence hors du dossier de cette application. Éviter d’utiliser une sinusoïde seule pour conclure à une précision de détection de parole.

| Essai | Référence à noter | Mesure / observation |
| --- | --- | --- |
| A puis B | A 10 s, B 30 s, silences annotés | Temps bruts, 25/75 %, reste 4:50/4:30 |
| Silence | 20 s sans parole | Aucun temps de parole, silence +20 s |
| Simultané | A+B pendant 5 s | Chaque voix +5 s, chevauchement +5 s |
| Bruits | 20 s de clavier, notifications, musique | Faux positifs, seuils requis et compromis |
| Courtes pauses | 100/200/400 ms connues | Comparer strict et tolérant |
| Mute | Parole audible en amont, source OBS mutée | Aucun temps ajouté, état Muet |
| Fader et filtres | Modifier fader, noise gate, suppression du bruit | Impact sur magnitude et calibration |
| Renommage | Renommer A en cours de session | Le suivi de source doit continuer |
| Suppression / inactivité | Retirer ou désactiver une source | État inconnu ; aucun faux silence global |
| Déconnexion | Désactiver WebSocket pendant 10 s | Période inconnue, aucun rattrapage |
| Pause | Pause opérateur 10 s avec voix | Aucun temps audio/session analysé sur la pause |
| Thèmes | Créer 2 thèmes, budgets différents | Compteurs thème à zéro, cumul conservé |
| Enregistrement + stream | Activer les 2 automatismes, arrêt dans les 2 ordres | Un seul départ, arrêt au dernier actif |
| Overlay | Recharger/cacher, 2+ overlays, 5 layouts | Compteurs identiques, aucun double comptage |
| Alertes | Franchir seuils, laisser durer le chevauchement | Cooldown respecté, pas de son par défaut |
| Restauration | Ctrl+C, relancer, confirmer | Reprise en pause, période hors application exclue |

Enregistrer le résultat OBS, exporter JSON et CSV, comparer les transitions détectées à la référence annotée. Pour chaque personne : `erreur_ms = parole_mesurée_ms - parole_référence_ms` ; relever aussi faux positifs, faux négatifs, décalage d’ouverture/fermeture et erreur de chevauchement. Le mode tolérant intègre volontairement certaines pauses ; utiliser la même convention dans la référence.

Le délai de confirmation et la période de rafraîchissement affectent la visibilité des transitions, même si le début/fin est réconcilié dans le registre. Mesurer séparément la latence visuelle et l’erreur des durées exportées.

## Fiche de résultat à compléter

```text
Date / opérateur :
Windows / OBS / WebSocket :
Sources et routage :
Filtres / faders / casque :
Référence utilisée et convention de pauses :
Seuils A / B, attaque, relâchement, délai sans mesure :
Durées référence A / B / chevauchement :
Durées exportées A / B / chevauchement :
Erreurs et faux positifs / négatifs :
Latence visuelle observée :
Transparence et 5 layouts vérifiés :
Automatisation / reconnexion / restauration vérifiées :
Acceptation opérateur et réserves :
```
