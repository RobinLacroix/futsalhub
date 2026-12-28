# Suivi individuel, semaine d'équipe et staff : spécification d'ensemble

Date : 2026-12-27
Statut : à valider par Robin. Aucun code écrit, aucune migration créée.
Maquette : [maquettes-suivi-semaine-staff.html](maquettes-suivi-semaine-staff.html)

Ce document fixe la cohérence des six demandes et découpe le travail en 8 lots. Chaque lot aura son propre plan d'implémentation. Les décisions communes (§1 à §4) valent pour tous.

---

## 1. Le fil conducteur

Les six demandes forment une seule boucle hebdomadaire :

```
Match (samedi) ──► Débrief staff (lundi) ──► Thème de la semaine ──► Séances (mer., ven., lun.)
   ▲     │                    │                                              │
   │     └─ Carte de mi-temps │                                              ▼
   │                          └──► Retours individuels, clips ──►  Plan du joueur (cycle)
   └────────── Mon match : consignes + CPA du match ◄───────────────────────┘
```

**Le lien commun est le principe de jeu.** Un objectif individuel, un thème de semaine, une fiche CPA, un clip et une consigne portent chacun, en option, un principe issu de la même liste : la nomenclature du club (49 concepts, `context/futsal.md`). C'est ce qui permet de dire « ce clip concerne ton axe 1 » ou « ces 3 procédés travaillent le thème retenu ».

Trois règles de conception, applicables partout :

1. **Peu de texte.** 2 axes par joueur, 3 consignes par match, 3 faits par débrief. Les limites sont imposées par la base, pas seulement par l'écran.
2. **Brouillon par défaut.** Rien n'arrive au joueur sans un geste « Publier » du staff.
3. **Vide veut dire absent.** Un bloc sans contenu ne s'affiche pas côté joueur. Pas de « aucune consigne » qui culpabilise tout le monde.

## 2. Décisions actées

| Sujet | Décision | Origine |
|---|---|---|
| Analyse du lundi | Règles calculées, aucune IA, aucune donnée envoyée à un tiers | Robin, 27/12 |
| Cycles | Dates communes à l'équipe, décalage possible pour un joueur | Robin, 27/12 |
| CPA | La fiche décrit les rôles, **aucun nom de joueur** | Robin, 27/12 |
| Tarifs | Grille retirée, « Gratuit pendant la bêta » | Robin, 27/12 |
| Suspensions | L'app compte et alerte, le staff confirme. Jamais de suspension automatique | Proposé, §11 |
| Vidéos CPA existantes | Restent où elles sont dans Partage, la fiche les référence | Proposé, §5 |
| Navigation joueur | 5 onglets conservés, aucun ajouté | Proposé, §4 |

**Conséquence du choix « aucun nom » :** « Mon match » affiche les CPA prévus et tous leurs rôles, mais ne peut pas dire au joueur « toi, tu es au second poteau ». Si le besoin apparaît, la consigne individuelle (120 caractères) sert à ça.

## 3. L'existant : ce qu'on réutilise

| Besoin | Ce qui existe | Décision |
|---|---|---|
| Vidéos CPA | `shared_content`, `shared_content_folders`, suivi des vues | Réutilisé tel quel |
| Schéma animé côté mobile | `DrillPlayer.tsx`, lecture seule | Réutilisé dans l'espace joueur |
| Accès du joueur aux schémas | **Interdit** : `schematics_select` exige `has_club_access` | Lecture par RPC ciblée, la policy ne change pas |
| Entretiens | `player_events` type `interview`, un seul texte `report` | Reste privé staff, sert de point de départ au plan |
| Note staff par match | `match_player_coach_notes`, staff seulement | Reste privée. Le retour joueur va dans une table séparée |
| Consignes de match | `matches.convocation_message` | Reste logistique (lieu, heure). Les consignes tactiques sont ailleurs |
| Thème de séance | `trainings.theme`, `key_principle`, `session_id` | Réutilisé. Le thème de semaine le préremplit |
| Procédés | `training_procedures` : `theme`, `principes[]` | Réutilisé pour proposer du contenu selon le thème |
| Calculs de match | `matchInsights.ts`, `matchRotations.ts`, `matchMomentum.ts` | Réutilisés pour la mi-temps et le débrief |
| Fin de mi-temps | `nextHalf()` dans `useMatchRecorder.ts` | Point d'entrée de la carte de mi-temps |
| Suspension | `player_events` type `suspension`, `matches_suspended` ; statut `suspendu` dans `player_availability` | Étendu, pas de nouvelle table |
| Notifications | `notifications`, préférences par type, push | Nouveaux types ajoutés |
| Clips de séance | Replay Tagger : polarité, principe, joueurs, marque « à diffuser », effectif synchronisé avec les ids FutsalHub | Source des clips personnels, en deux temps |

### Le piège de confidentialité à connaître avant de coder

En base, un droit de lecture ouvre **toute la ligne**, pas certaines colonnes. Vérifié le 27/12 :

- un joueur peut lire toutes les colonnes de `matches` et de `trainings` pour son équipe ;
- tous les joueurs d'une équipe peuvent lire tout `shared_content` de cette équipe, fichiers compris.

Donc : **aucun contenu privé staff ne s'ajoute à `matches` ou `trainings`, et aucun clip individuel ne passe par `shared_content`.** Tout ce qui est privé ou individuel a sa table, fermée aux joueurs, avec lecture par RPC `get_my_*`.

À corriger au lot 3, car la colonne est déjà exposée : `matches.coach_evaluation` part dans `match_staff_reviews`.

## 4. Navigation

### Espace joueur (5 onglets, inchangés en nombre)

| Aujourd'hui | Demain | Contenu |
|---|---|---|
| Calendrier | **Ma semaine** | Thème, à préparer, séances et matchs. La réponse aux convocations reste en haut |
| Ma fiche | **Ma fiche** | Segments : Mon plan (par défaut) · Mes stats · Santé |
| Questionnaires | Questionnaires | Inchangé : le signalement de douleur en dépend |
| Contenu | **Contenu** | Segments : CPA · Mes clips · Dossiers |
| Fil | Fil | Inchangé |

Les routes `index`, `profile`, `questionnaires`, `shared`, `feed` gardent leur nom : les notifications déjà envoyées continuent d'ouvrir le bon écran.

### Espace staff

| Fonction | Où | Pourquoi là |
|---|---|---|
| Cahier de CPA | Bibliothèque, onglet « CPA » | À côté des schémas et procédés |
| Plan d'un joueur | Fiche joueur, première section | On y est déjà pendant un entretien |
| Vue du cycle | Effectif, bouton « Cycle en cours » | Suivi de l'avancement de tout le groupe |
| Préparer / Débriefer un match | Détail du match | Même écran avant et après |
| Débrief du lundi | Accueil, carte mise en avant le lundi ; permanent dans Plus | Un geste depuis l'accueil le jour utile |

---

## 5. Lot 2 : Cahier de CPA

**Rapport avec Partage.** Partage stocke les vidéos, le cahier les organise. Une vidéo n'est jamais copiée ni déplacée. Le dossier CPA actuel continue de fonctionner pendant toute la transition.

**Fiche CPA**

| Champ | Règle |
|---|---|
| Nom | Appellation du vestiaire, obligatoire |
| Famille | Sortie de pression · Touche mi-terrain · Touche offensive · Corner · Coup franc |
| Côté | Offensif ou défensif |
| Signal | Le geste ou mot d'appel, 60 caractères |
| But recherché | Une phrase |
| Déclencheur | Ce qui lance la combinaison |
| Rôles | 2 à 5 : intitulé + consigne courte. Aucun nom de joueur |
| Critères observables | 2 au maximum |
| Erreur fréquente | 1 |
| Principes liés | Au moins 1 pour publier : une CPA applique un moyen du projet de jeu |
| Schéma animé | 0 ou 1, choisi dans la bibliothèque |
| Vidéos | 0 à n, choisies dans Partage |
| Équipes | Une ou plusieurs ; aucune = tout le club |
| État | Brouillon, publiée, archivée |

Les 4 premières familles correspondent à ton inventaire de 15 CPA. Le format (2 critères, 1 erreur) reprend celui du référentiel de jeu déjà validé.

**Reprise de l'existant.** Depuis le dossier CPA, bouton « Créer les fiches ». L'app liste les vidéos ; tu regroupes celles d'une même CPA, tu donnes le nom et la famille, elle crée des brouillons. Aucun découpage automatique des noms de fichier.

**Écran joueur.** Liste par famille, recherche par nom. Dans la fiche : schéma animé d'abord, puis signal, rôles, critères, vidéos. Une pastille « Au programme de samedi » remonte les CPA du prochain match.

**Suivi.** Le compteur de vues existant de chaque vidéo est réutilisé. Pas de second système.

**Données**
- `set_pieces` : champs ci-dessus, `roles jsonb`, `principles text[]`, `schematic_id`, `status`, `sort_order`, `club_id`.
- `set_piece_teams (set_piece_id, team_id)`.
- `set_piece_contents (set_piece_id, content_id, sort_order)`.
- RPC joueur `get_my_set_pieces()` : fiches publiées de ses équipes, avec les données du schéma lié et les seules vidéos qu'il a le droit d'ouvrir.

**Cas limites**
- Vidéo partagée à l'équipe A seule, fiche ouverte à A et B : l'éditeur avertit avant publication, le joueur B ne voit pas la vidéo.
- Vidéo ou schéma supprimé : le lien disparaît, la fiche reste.
- Fiche archivée mais prévue dans un match passé : toujours visible dans ce match.

**Accepté quand :** les 15 CPA sont créables depuis le dossier actuel sans renvoyer un seul fichier ; un joueur lit l'animation sur son téléphone ; un joueur U16 ne voit pas les fiches réservées aux seniors.

---

## 6. Lot 1 : Plan individuel

**Le cycle.** Créé une fois pour un groupe d'équipes (exemple : A + B), avec début, point à mi-parcours et fin. 6 semaines proposées par défaut, modifiable. Un joueur partagé entre A et B a **un seul plan** par cycle.

**Le plan d'un joueur**

| Bloc | Limite | Exemple |
|---|---|---|
| Mon rôle | 1 intitulé, 3 attentes avec ballon, 3 sans | « Ailier · Lever la tête avant de frapper » |
| Mes points forts | 2 | « Capacité à éliminer en un contre un » |
| Mes axes | **2 maximum** | voir ci-dessous |
| Note du staff | Libre, **jamais visible du joueur** | table séparée |

**Un axe** contient : un titre, un principe (option), un **critère observable** obligatoire, l'action du joueur, l'engagement du staff.

> Mauvais critère : « être plus rigoureux ». Bon critère : « Sur une possession, je joue en 2 touches quand je suis pressé. » L'aide sous le champ affiche cet exemple.

**Déroulé**

1. *Préparer.* Le staff part d'un plan vide, du plan précédent (le rôle est repris) ou d'un entretien ouvert à côté. Rien n'est copié automatiquement de l'entretien.
2. *Partager.* Pendant ou après l'entretien. Le joueur reçoit une notification et confirme « J'ai lu mon plan ». Ce n'est pas une signature : libellé volontairement neutre.
3. *Point à mi-parcours.* Le joueur se situe sur chaque axe, puis le staff. Échelle commune de 4 niveaux : Pas encore · Parfois · Souvent · Acquis. Commentaire facultatif.
4. *Bilan.* Même échelle, puis une décision par axe : Acquis, Poursuivre, Remplacer. « Poursuivre » reporte l'axe dans le cycle suivant.

**Avis croisé sans influence.** Le staff voit l'avis du joueur seulement après avoir enregistré le sien, et le joueur voit celui du staff à la publication du point. L'écart entre les deux est le sujet de discussion utile, il est mis en évidence.

**Vue du cycle (staff).** Une ligne par joueur : état du plan, lu ou non, avancement des 2 axes, écart d'avis. Filtres « Sans plan », « Non lu », « Point à faire ». Tri par ce qui manque, jamais par niveau : ce n'est pas un classement.

**Côté joueur, « Ma fiche » ouvre sur « Mon plan ».** Les statistiques passent dans le deuxième segment. La section « Événements » est retirée de l'espace joueur : la base l'interdit aux joueurs, elle est donc vide pour eux, et un compte à la fois joueur et staff y verrait ses entretiens.

**Données**
- `development_cycles (club_id, name, season, starts_on, midpoint_on, ends_on, closed_at)` et `development_cycle_teams`.
- `player_plans (cycle_id, player_id, role_title, with_ball text[], without_ball text[], strengths text[], status, shared_at, acknowledged_at, starts_on, ends_on)`, unique `(cycle_id, player_id)`. Les dates du plan ne sont remplies que pour un joueur décalé.
- `player_plan_objectives (plan_id, position 1 ou 2, title, principle, criterion, player_action, staff_commitment, outcome)`, unique `(plan_id, position)` : la limite de 2 est garantie par la base.
- `player_objective_reviews (objective_id, moment, author_kind, level 1 à 4, comment, published_at)`, unique `(objective_id, moment, author_kind)`.
- `player_plan_staff_notes (plan_id, note)`.
- RPC joueur : `get_my_development_plan()`, `acknowledge_my_plan()`, `submit_my_objective_review()`.

**Cas limites**
- Joueur sans compte : plan utilisable par le staff, mention « Sans compte » et export PDF.
- Cycle, saisie, partage, avis et clôture se font sur mobile, iPad et web, avec les mêmes règles (demande du 2026-12-28).
- Plan modifié après partage : le joueur voit « Mis à jour le… », pas de nouvelle confirmation sauf si un axe change.
- Joueur blessé : dates propres au plan, le cycle de l'équipe ne bouge pas.
- Joueur parti : plan clos, historique conservé.

**Accepté quand :** un plan complet se saisit en moins de 5 minutes ; le troisième axe est refusé ; un joueur ne peut lire ni la note du staff, ni le plan d'un autre, ni un brouillon ; l'avis du joueur reste masqué au coach qui n'a pas donné le sien.

---

## 7. Lot 3 : Ma semaine et Mon match

### Ma semaine

De haut en bas :
1. **À faire** : répondre à une convocation, remplir un questionnaire, lire son plan. Disparaît quand tout est fait.
2. **Thème de la semaine** : phase, principe, une phrase du coach.
3. **À préparer** : 1 à 3 éléments (vidéo, fiche CPA ou schéma), avec durée estimée saisie par le staff.
4. **Séances et matchs** : la liste actuelle, avec le thème de chaque séance.

**Quand commence la semaine ?** La réunion a lieu le lundi vers 20h30, *après* la séance de la A. La semaine d'équipe va donc par défaut **du mardi au lundi suivant** : le thème décidé couvre mercredi, vendredi, le match et la séance du lundi d'après. Dates modifiables.

Le thème préremplit les nouvelles séances de la période. Il n'écrase jamais une séance déjà renseignée.

### Mon match

| Moment | Contenu |
|---|---|
| Avant | 3 consignes d'équipe au maximum, 5 CPA au maximum, consigne individuelle facultative (120 caractères), rappel de ses 2 axes |
| Après | 1 point fort, 1 point à travailler (160 caractères chacun), clips du match s'il y en a |

- Visible seulement des joueurs convoqués. Un joueur non convoqué voit le match, pas les consignes.
- Le staff remplit les retours en liste : une ligne par joueur, avancement « 9 sur 12 », bouton « Publier les retours » unique. Un joueur sans retour ne reçoit rien ; l'app prévient le staff avant l'envoi avec la liste des oubliés.
- Le point à travailler peut être relié à l'un de ses axes en un geste.
- Publication le jour du match déconseillée : l'app propose « Programmer au lundi 21h30 », modifiable. La publication à chaud reste possible.

### Mise en place

**Données**
- `team_week_plans (team_id, starts_on, ends_on, theme, principle, message, published_at)`, unique `(team_id, starts_on)`.
- `team_week_items (week_plan_id, kind, content_id | set_piece_id | schematic_id, minutes, sort_order)`, une seule cible par ligne.
- `match_plans (match_id, instructions text[] max 3, published_at)` et `match_plan_set_pieces (match_id, set_piece_id, sort_order)`.
- `match_player_feedback (match_id, player_id, instruction, strength, improvement, objective_id, publish_at, seen_at)`.
- `match_staff_reviews (match_id, evaluation, halftime_messages text[], notes)` : staff seulement. Reprend `matches.coach_evaluation`.
- RPC joueur : `get_my_week()`, `get_my_match_sheet(p_match_id)`, `mark_my_match_feedback_seen()`.
- `publish_at` est vérifié à la lecture. `pg_cron`, déjà installé, ne sert qu'à envoyer la notification.

**Déplacement de `coach_evaluation`.** Les apps mobiles installées lisent encore l'ancienne colonne. Ordre obligatoire : créer et recopier, publier web et mobile, puis vider l'ancienne colonne dans une seconde migration. Jamais en une fois.

**Accepté quand :** un joueur trouve le thème et le contenu à préparer sans quitter le premier onglet ; un non-convoqué n'obtient aucune consigne même en appelant l'API ; les retours programmés n'existent pas pour le joueur avant l'heure.

---

## 8. Lot 4 : Carte de mi-temps

**Contrainte : 5 à 10 minutes de pause, souvent sans réseau, un seul coup d'œil.** Donc aucun appel réseau pour l'afficher : tout vient du journal local du match.

**Déclenchement.** Le bouton « Passer en 2e mi-temps » garde son comportement, puis la carte s'ouvre. Elle se ferme d'un geste et se rouvre depuis l'en-tête. Elle ne bloque jamais la reprise de la saisie.

**Contenu, dans cet ordre**
1. Score et tirs des deux équipes (barre partagée de `MatchStatsPanel`).
2. **Trois faits au maximum**, écrits en une phrase. Exemple : « 11 de leurs 14 tirs sont partis de notre côté gauche. »
3. Buts par type, marqués et encaissés.
4. Temps de jeu : les 3 joueurs les plus utilisés et ceux qui n'ont pas joué.
5. Alertes : fautes cumulées, cartons, expulsion en cours.
6. **Mes 3 messages** : champ court, ou choix parmi les consignes du match.

**Pas de conseil de changement.** L'analyse du 27/12 sur 53 matchs n'a trouvé aucun seuil individuel de durée ni aucune association fiable. La carte montre des temps de jeu, elle ne dit pas qui sortir.

**Honnêteté des chiffres.** Une ligne n'apparaît que si la mesure a vraiment été saisie. Les zones de tir demandent au moins 8 tirs localisés. Pertes et récupérations demandent au moins 5 actions saisies sur la période.

**Formes.** Téléphone : une colonne, chiffres en taille `hero`. Tablette : deux colonnes, faits à gauche, messages à droite. Un mode « Montrer » masque les noms et les alertes pour tourner l'écran vers le groupe.

**Technique.** Module pur `mobile/lib/halftime.ts` (événements vers carte), composant `components/recorder/HalftimeCard.tsx`. Aucune logique ajoutée dans `useMatchRecorder.ts` hormis l'ouverture. Les messages sont gardés localement et envoyés dans `match_staff_reviews` avec la file d'attente hors ligne existante. Mobile et tablette uniquement en première version ; le recorder web de 5 000 lignes n'est pas touché.

**Accepté quand :** la carte s'ouvre en mode avion ; ses chiffres sont égaux à ceux du rapport de match filtré sur la première période ; un but saisi en double ligne compte pour un seul tir cadré ; fermer l'app et la rouvrir conserve les messages.

---

## 9. Lot 5 : Débrief du lundi

### Ce que l'automatisme sait faire, et ne sait pas faire

J'ai testé la règle la plus naturelle (« signaler une mesure hors de ce qu'on a vu sur les 8 matchs précédents ») sur 46 matchs seniors :

| | Constats par match |
|---|---|
| Ordre réel des matchs | 1,26 |
| Ordre mélangé au hasard | 1,54 (de 1,30 à 1,78 dans 90 % des tirages) |

**La règle ne détecte rien de plus que la variation normale d'un match à l'autre.** Script : `livrables/futsal/2026-12/debrief-lundi/backtest_constats.py`. Une app qui écrirait « votre problème est X » mentirait avec aplomb.

Le rôle d'analyste est donc défini ainsi : **l'app établit les faits et pose les bonnes questions, le staff rend le verdict.** Chaque fait reçoit un verdict : *Confirmé à la vidéo*, *Circonstance*, *À suivre*. Seul un fait confirmé peut alimenter le thème.

### Deuxième constat : la saisie

Les tirs sont exploitables sur 45 matchs de la A et 11 de la B. Pertes et récupérations le sont sur 30 matchs de la A et **2 seulement de la B**. Le débrief affiche donc un bandeau « Fiabilité de la saisie » par match, et n'écrit aucun fait sur une famille de mesures mal saisie.

### Le déroulé : 30 minutes, 5 temps

| Temps | Durée | L'app prépare | Le staff décide |
|---|---|---|---|
| 1. Suites | 3 min | Actions de la semaine passée | Fait, reporté, abandonné |
| 2. Match A | 8 min | Score, 3 faits, 2 questions, rappel des consignes et des messages de mi-temps | Verdicts, 1 à garder, 1 à corriger |
| 3. Match B | 8 min | Idem | Idem |
| 4. Joueurs | 6 min | Absents, douleurs, suspensions, plans dont le point est dû, retours manquants | Qui fait quoi |
| 5. Semaine | 5 min | Principes liés aux faits confirmés, procédés correspondants de la bibliothèque | Thème, message, contenu à préparer |

Les blocs sans match ce week-end disparaissent. Les durées servent de repère, sans chrono bloquant.

### Les faits calculés

Comparaison : 8 derniers matchs de **la même équipe**, 5 au minimum. Sinon le chiffre s'affiche seul, avec « pas encore de référence ».

| Famille | Mesures | Condition de saisie |
|---|---|---|
| Volume | Tirs, tirs concédés, part des tirs | 5 tirs de chaque côté |
| Efficacité | Cadrage, buts par tir, des deux côtés | idem |
| Possession | Pertes, solde récupérations moins pertes | 10 actions saisies |
| Buts | Par type, marqués et encaissés | but typé |
| Périodes | Écart de tirs entre 1re et 2e mi-temps | 5 tirs par période |
| Jeu à 5 | Buts pour et contre | périodes de jeu à 5 saisies |

Un fait s'écrit toujours : **valeur, référence, nombre de matchs**. Exemple : « 19 tirs concédés, contre 9 à 16 sur les 8 derniers matchs. » Mots interdits dans les phrases types : « à cause de », « problème », « il faut ».

Sélection des 3 faits : d'abord les buts encaissés par type s'il y en a au moins 2 du même, puis les valeurs hors de l'intervalle, puis la plus éloignée de la médiane. À partir de 5 matchs d'affilée du même côté de la médiane, mention « 5e match de suite ».

### Le compte rendu

Il s'écrit tout seul à partir des décisions : pas de second document à rédiger. Une page : présents, match(s), à garder, à corriger, joueurs, thème, actions avec responsable et date. Bouton « Clôturer » qui propose, case par case, de publier la semaine et les retours joueurs. Copie en texte pour WhatsApp et impression PDF depuis le web.

**Le compte rendu est réservé au staff.** Le texte copié exclut par défaut la rubrique Joueurs (santé, entretiens) : il finit souvent dans un groupe WhatsApp.

**Données**
- `staff_meetings (club_id, held_on, attendees uuid[], closed_at)`.
- `staff_meeting_matches (meeting_id, match_id, facts jsonb, keep, improve)` : `facts` fige les chiffres et verdicts du jour ; une correction ultérieure du match ne réécrit pas l'histoire.
- `staff_actions (meeting_id, title, owner_user_id, player_id, due_on, status)`.
- Règles dans un module pur `debrief/facts.ts`, identique web et mobile, avec le même jeu de tests.
- Web d'abord (réunion sur ordinateur ou iPad), mobile en consultation et cochage des actions.

**Accepté quand :** le débrief de deux matchs se prépare sans aucune saisie préalable ; aucun fait n'apparaît sur une mesure non saisie ; un compte rendu clôturé reste identique après correction du match ; un joueur n'obtient rien, même par l'API.

---

## 10. Lot 6 : Mes clips

**Un clip** : vidéo courte, polarité (*Positif* ou *À corriger*), principe, commentaire (160 caractères), 1 à n destinataires, axe lié facultatif. Même vocabulaire que Replay Tagger.

**Équilibre.** À l'envoi, si les 3 derniers clips reçus par le joueur sont tous « À corriger », l'app le signale. Elle n'empêche pas.

**Confidentialité.** Chaque destinataire voit seulement qu'il est concerné, pas la liste des autres. Espace de stockage séparé `player-clips`, fermé, liens temporaires. Un clip YouTube « non répertorié » est accepté, avec l'avertissement que toute personne ayant le lien peut le voir.

**Poids.** À 12 Mbit/s, 12 secondes pèsent environ 19 Mo ; 30 secondes approcheraient la limite actuelle de 50 Mo. Régler OBS à 6 Mbit/s divise ce poids par deux. Durée conseillée : 20 secondes. À raison de 5 clips de 15 Mo par semaine, une saison de 40 semaines pèse 3 Go : l'espace utilisé est affiché au staff, avec suppression en lot des clips de plus de 3 mois.

**Deux temps.**
1. Envoi depuis le téléphone, l'iPad ou le web.
2. Envoi groupé depuis Replay Tagger des clips marqués « à diffuser », avec le compte du coach, sur le modèle de `sync-players`. Polarité, principe et joueurs sont déjà renseignés. Ce second temps revient sur une décision d'octobre (« pas au programme ») : à lancer seulement si le premier est vraiment utilisé.

**Données** : `player_clips (club_id, match_id | training_id, polarity, principle, comment, file_path | url, published_at)`, `player_clip_recipients (clip_id, player_id, objective_id, seen_at)`. RPC `get_my_clips()`, `mark_my_clip_seen()`.

**Accepté quand :** un coéquipier non destinataire ne peut ouvrir ni la ligne ni le fichier ; le joueur retrouve le clip dans « Mon match » et dans « Mes clips » ; supprimer un clip supprime son fichier.

---

## 11. Lot 7 : Suspensions

Ta crainte est fondée : la date d'effet dépend de la commission, l'app ne peut pas la connaître. **Elle aide à ne rien oublier, elle ne décide pas.**

| État | Qui le pose | Effet |
|---|---|---|
| À vérifier | L'app, après un rouge ou un seuil de jaunes | Alerte staff uniquement |
| Confirmée | Le staff : nombre de matchs, date d'effet, compétition | Avertissement à la convocation |
| Purgée | Le staff, sur proposition de l'app après chaque match concerné | L'alerte disparaît |
| Sans suite | Le staff | Conservée dans l'historique |

- Avertir n'est pas bloquer : le coach peut convoquer malgré tout, après confirmation.
- Seul un match **joué de la compétition visée** est proposé comme purgé.
- Le joueur voit sa suspension une fois confirmée, jamais « à vérifier ».
- **Aucun seuil par défaut.** Tant que ton règlement n'est pas saisi, l'app compte les cartons sans rien conclure. Les seuils sont réglables par compétition et par saison, avec la date et la référence du texte.

**Données** : `player_events` gagne `suspension_status`, `effective_from`, `competition`, `served_match_ids`. Les suspensions existantes deviennent « confirmées ». Nouvelle table `competition_discipline_rules`. RPC joueur `get_my_suspension()`.

**Prérequis :** recevoir le règlement (PDF). Sans lui, ce lot ne démarre pas.

---

## 12. Lot 0 : Page d'accueil

Fichier unique : `app/landingpage/page.tsx`. Aucune dépendance avec les autres lots.

| Affiché | Vérification | Correction |
|---|---|---|
| « 500+ coachs », « 10K+ séances », « 3K+ matchs », « 98 % » | Rien ne l'étaye ; ta base contient 80 matchs exportés | Bandeau supprimé, remplacé par « Conçu et utilisé chaque semaine au Paris XIV Futsal » |
| « Rejoint par 500+ coachs » (haut et bas de page) | Idem | « En bêta avec un club de R1 Île-de-France » |
| Tarifs 0, 12, 29 € et essai de 14 jours | Aucun paiement dans le code | « Gratuit pendant la bêta », un seul bouton |
| « Support dédié 24/7 » | Projet mené seul | « Une question ? Réponse du créateur par email » |
| « Séances et schémas consultables sans connexion » | Seuls le match et les jeux de séance ont un mode hors ligne | « La saisie du match fonctionne sans réseau » |
| Import CSV ou Excel des séances | Seul l'import de joueurs a été trouvé | « Import de l'effectif depuis Excel » |
| « +100 exercices » | Nombre non vérifié | Retirer le nombre |
| Liens Roadmap, Changelog, réseaux, mentions, CGU | Tous mènent à `#` | Retirer, sauf Confidentialité vers `/privacy` |
| « iOS et Android » | Fiches des deux boutiques préparées, disponibilité Android non vérifiée | N'afficher que les plateformes réellement téléchargeables |
| Menu « Features », « Pricing » | Anglais, et Pricing disparaît | « Fonctionnalités », « Démo », « Questions » |
| Émojis comme icônes | Rendu variable selon l'appareil | Icônes Lucide, déjà importées |

La mention du club demande ton accord, et celui du club. Les **mentions légales** manquent réellement : à rédiger avant d'ouvrir la bêta, avec des informations que toi seul as.

**Accepté quand :** chaque affirmation de la page correspond à une fonction existante ; aucun lien ne mène à `#` ; lecture correcte à 375 px de large.

---

## 13. Règles techniques communes

- **Chaîne** composant → service → RPC. Aucun accès direct à la base depuis un écran.
- **Écriture** : `has_team_write_access`, ou `has_club_write_access` pour ce qui concerne plusieurs équipes. `has_team_access` et `has_player_access` acceptent le rôle `viewer` : lecture seulement.
- **Lecture des contenus staff** (débrief, notes de plan, notes de match) : rôles `admin` et `coach` seulement. `has_club_access` ne convient pas, il inclut `viewer` et `medical`.
- **Écriture sur un joueur** : aucune garde dédiée n'existe. Créer `has_player_write_access(p_player_id)`, vraie si l'appelant peut écrire dans l'une des équipes du joueur.
- **Lecture joueur** : uniquement par `get_my_*`, identité prise dans `auth.uid()`, jamais de `p_player_id`.
- `REVOKE ALL ... FROM PUBLIC` sur chaque fonction, comparaisons compatibles avec NULL, bloc de vérification en fin de migration.
- Une migration par lot, rejouable, fichier dans `supabase/migrations/`, appliquée par Robin.
- **Principes** : une liste partagée `lib/tactics/principles.ts` (web et mobile, contenu identique), issue des 49 concepts. Valeur stockée en texte. Un club externe peut saisir la sienne. Les `principes[]` déjà en base ne sont pas modifiés.
- **Données de santé** : aucune dans les plans, clips, comptes rendus copiés ou notifications. Le texte d'une notification ne contient ni consigne ni évaluation, seulement « Ton plan est disponible ».
- **Notifications** : `plan_shared`, `plan_review_due`, `week_published`, `match_feedback`, `clip`. Un envoi groupé par publication, chacune désactivable. Les ajouter aussi au gestionnaire d'ouverture de `mobile/app/_layout.tsx`.
- **Tests** : le dépôt n'en a pas. Les modules purs (mi-temps, faits du débrief) sont les seuls où une erreur serait invisible à l'œil : ils reçoivent des tests sur des matchs réels anonymisés. `tsc` à 0 erreur partout.

## 14. Règles d'interface communes

- Composants `components/ui` et jetons de `tokens.ts`. Aucune couleur ni taille écrite à la main.
- Une seule action principale par écran. Cibles de 44 pt, espacées d'au moins 8.
- La couleur ne porte jamais seule le sens : *Positif* et *À corriger* ont une icône et un mot.
- Formulaires longs (plan, débrief) : enregistrement automatique du brouillon, état « Enregistré » visible, étiquette au-dessus du champ, aide sous le champ, compteur à l'approche de la limite.
- Réordonner par boutons monter et descendre, pas seulement par glisser.
- Chaque écran définit quatre états : chargement, vide avec action, erreur avec « Réessayer », hors ligne.
- Contrôle en thème clair et sombre, à 375 px, avec la plus grande taille de texte.

## 15. Ordre et point d'arrêt

| Lot | Contenu | Dépend de |
|---|---|---|
| 0 | Page d'accueil | rien |
| 1 | Plan individuel | rien |
| 2 | Cahier de CPA | rien |
| 3 | Ma semaine, Mon match | 2 (CPA du match), 1 (rappel des axes) |
| **Arrêt** | **Ouvrir la bêta externe et observer 4 semaines** | |
| 4 | Carte de mi-temps | 3 (enregistrement des messages) |
| 5 | Débrief du lundi | 3, 4 |
| 6 | Mes clips | 1, 3 |
| 7 | Suspensions | règlement reçu |

**Pourquoi le plan d'abord :** les entretiens de la B sont déjà préparés, le premier cycle peut démarrer en janvier.

**Pourquoi un arrêt :** ces 8 lots représentent beaucoup d'écrans pour un seul club. Après le lot 3, l'app raconte une histoire complète au joueur. C'est le moment de vérifier que d'autres coachs la veulent.

**Mesures d'usage à 4 semaines**, qui décident de la suite :
- plans lus par au moins 80 % des joueurs ayant un compte ;
- point à mi-parcours rempli par au moins 60 % ;
- « à préparer » ouvert par au moins 50 % avant la première séance.

En dessous, on simplifie avant d'ajouter.

## 16. Hors périmètre

IA rédactrice, attribution nominative des CPA, messagerie, classement des joueurs, accès parent, bilan de forme avant séance, recorder web, lecture vidéo dans l'app (les vidéos s'ouvrent comme aujourd'hui), adaptation aux autres sports.

## 17. Ce que j'attends de toi

1. Le règlement disciplinaire de tes compétitions, pour le lot 7.
2. Ton accord et celui du club pour citer le Paris XIV Futsal sur la page d'accueil.
3. Les informations d'éditeur pour les mentions légales.
