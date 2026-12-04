# Salon ambré · version 0.2.0

Un habillage de temps de parole pour une scène de discussion chaleureuse : brun espresso, crème, cuivre et or doux. Les compteurs occupent le bas de l’image, associés aux deux caméras. L’indication de parole repose sur une bordure, un point et un texte ; elle ne change pas la taille des cartes.

## Choisir l’habillage

1. Ouvrir **Overlay → Apparence → Ambiance**.
2. Choisir **Salon ambré**. Le préréglage adapte les couleurs, la largeur et les espacements dans l’aperçu.
3. Ajuster les cases **Éléments visibles**, puis cliquer sur **Enregistrer l’overlay** pour utiliser le résultat sur le stream.

Le profil **Salon ambré** est également fourni pour les nouvelles installations. Une installation existante peut garder tous ses anciens profils et choisir simplement l’ambiance dans le menu. Le thème Classique reste disponible.

## Titre personnalisé

Dans **Overlay → Apparence → Titre de l’overlay (Salon, vide = masqué)**, saisir le titre de l’émission. Le texte change immédiatement dans l’aperçu ; cliquer sur **Enregistrer l’overlay** pour le conserver. Un champ vide masque le titre et sa décoration. Aucun slogan n’est imposé par défaut. Ce titre est indépendant du nom du thème de discussion.

## Placement pour deux caméras

Pour une Browser Source 1920 × 1080 : largeur maximale de 1824 px, distance du bas de 26 px, texte de base de 34 px. Le bandeau apparaît au pied des caméras. Ajuster la distance du bas si votre scène contient déjà un pied de page, des sous-titres ou un autre habillage.

Les noms, le temps consommé, le restant, les parts, le thème, la barre et les alertes restent indépendants. Les noms affichés sont ceux configurés dans le dock. Le thème ne renomme aucune source et ne change aucun calcul audio, budget ou historique.

La première voix utilise un accent cuivré et la seconde un accent doré ; ces deux couleurs se règlent dans Apparence. Un compteur séparé utilise la même couleur que sa carte dans la vue d’ensemble. Pour plus de deux intervenants, les cartes supplémentaires gardent leurs couleurs configurées et reviennent à la ligne au besoin.

## URL

```text
http://127.0.0.1:17890/overlay?theme=salon
http://127.0.0.1:17890/overlay?theme=salon&participant=a
http://127.0.0.1:17890/overlay?theme=salon&participant=b
http://127.0.0.1:17890/overlay?theme=salon&layout=compact
```

Sans paramètre `theme`, l’overlay utilise le choix enregistré dans le dock. Le paramètre force une ambiance uniquement pour la Browser Source concernée. Les dispositions horizontale, verticale, compacte, cartes et barre restent disponibles.

## Vérification

Tests automatisés de migration des réglages 0.1.1, validation des paramètres, sauvegarde des profils et conservation des durées audio. Inspection Chromium sur une composition à deux caméras, vérification des cinq dispositions, du compteur individuel et de l’aperçu dynamique. Le rendu HTML reste transparent.

L’habillage est dessiné en HTML/CSS. Aucune image de fond, caméra, identité ou création graphique tierce n’est incorporée au programme ou au dépôt. Les références et les compositions de travail restent locales.
