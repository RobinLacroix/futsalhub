# Lot 1 : plan individuel. Plan d'implémentation

> **Exécution :** tâche par tâche, dans l'ordre, en session. Pas de suite de tests dans ce dépôt : `tsc`, tests SQL fournis et contrôle dans le simulateur. **La tâche 1 est un arrêt : rien ne se publie avant que Robin ait appliqué la migration.**

**But :** le staff prépare et partage le plan d'un joueur (rôle, 2 axes au maximum), le joueur le lit, chacun donne son avis sans voir celui de l'autre.

**Spec :** [§6, §13 et §14](../specs/2026-12-27-suivi-individuel-semaine-staff-design.md)

**Architecture :** écran → service → RPC `SECURITY DEFINER` → tables fermées.

**Code prêt**, dans [2026-12-27-plan-individuel/](2026-12-27-plan-individuel/) :

| Fichier | Contenu |
|---|---|
| [migration.sql](2026-12-27-plan-individuel/migration.sql) | 6 tables, 26 fonctions (dont 3 existantes étendues), droits, vérification finale |
| [test.sql](2026-12-27-plan-individuel/test.sql), `test-stubs.sql`, `test.mjs` | 50 scénarios d'accès sur un Postgres en mémoire |
| [check-cycle.ts.txt](2026-12-27-plan-individuel/check-cycle.ts.txt) | 12 vérifications des règles de la vue du cycle |
| `tache2` à `tache5` `.patch` | Code des tâches 2 à 5 |

## Choix faits en écrivant le plan

1. **Aucune policy RLS sur ces tables.** Une policy filtre des lignes, pas des colonnes : elle ne sait pas dire « le joueur a répondu, mais tu ne vois pas quoi ». Les tables n'ont ni policy ni droit, seules les fonctions y accèdent.
2. **Enregistrement automatique sur le brouillon seulement.** Sur un plan partagé, le joueur lirait des phrases à moitié écrites. Il faut appuyer sur « Mettre à jour le plan ».
3. **Avis figés dès que les deux existent.** Sinon le coach pourrait corriger le sien après avoir lu celui du joueur.
4. **Axe évalué, axe figé.** Titre et critère ne changent plus dès le premier avis.
5. **Le point s'ouvre à la main.** Un bouton prévient tout le groupe. Pas d'envoi automatique à la date : le staff choisit le moment.
6. **Deux coachs, un plan.** Un numéro de version refuse d'écraser le travail de l'autre.
7. **Tout se fait aussi sur le web** (demande de Robin, 2026-12-28) : cycle, saisie, partage, avis, clôture. Mêmes règles que sur mobile. L'impression n'existe que sur le web.

## Contraintes

- `npx tsc --noEmit` à 0 erreur après chaque tâche, dans `mobile/` ou à la racine selon le cas.
- Types dans le service, pas dans `types/index.ts`.
- `principles.ts`, `developmentCycle.ts`, `usePlanSaver.ts` et le service de plan sont dupliqués web et mobile : toute correction se fait des deux côtés.
- Le texte des notifications ne contient ni consigne ni évaluation.

## Tâche 1 : la base

**Crée :** `supabase/migrations/20261228100000_individual_development_plans.sql`

- [x] **Étape 1.** Vérifier que l'horodatage est libre : `ls supabase/migrations | grep 20261228100000` ne renvoie rien.
- [x] **Étape 2.** Vérifier que les trois fonctions de notification n'ont pas changé en base depuis le 2026-12-27 : `get_my_notification_counts`, `get_my_notification_preferences`, `set_my_notification_preference`. La migration les remplace en entier. Lire leur définition avec le rôle `claude_audit`.
- [x] **Étape 3.** Copier la migration :

```bash
cp docs/superpowers/plans/2026-12-27-plan-individuel/migration.sql supabase/migrations/20261228100000_individual_development_plans.sql
```

- [x] **Étape 4.** La tester. `PGLITE` désigne un dossier hors du dépôt où `@electric-sql/pglite@0.2.17` est installé. Attendu : `50 vérifications passées, migration rejouable`.

```bash
PGLITE=/chemin/vers/pglite node docs/superpowers/plans/2026-12-27-plan-individuel/test.mjs supabase/migrations/20261228100000_individual_development_plans.sql
```

- [x] **Étape 5. Arrêt.** Robin colle le fichier dans le SQL Editor, encadré par `BEGIN;` et `COMMIT;`. Les blocs finaux annulent tout si un droit est trop ouvert.
- [x] **Étape 6.** Contrôler sur la base réelle, avec `claude_audit` : 6 tables avec RLS, 0 policy, aucune fonction du lot exécutable par `anon`.

**Constat du 2026-12-28 :** la migration était déjà appliquée en production quand la tâche a commencé. Tables, colonnes, contraintes, index, corps des fonctions et droits comparés au fichier : identiques. Rien à rejouer.

## Tâche 2 : socle mobile

**Correctif :** `tache2-socle-mobile.patch`

**Crée :** `lib/tactics/principles.ts` (49 concepts), `lib/services/developmentPlans.ts`, `lib/developmentCycle.ts` (filtres, tri, dates), `hooks/usePlanSaver.ts`. **Modifie :** `lib/services/notifications.ts`.

- [x] **Étape 1.** Appliquer, depuis la racine de l'app :

```bash
patch -p1 --forward < docs/superpowers/plans/2026-12-27-plan-individuel/tache2-socle-mobile.patch
```

- [x] **Étape 2.** `cd mobile && npx tsc --noEmit` : 0 erreur.

## Tâche 3 : espace joueur mobile

**Correctif :** `tache3-joueur-mobile.patch`

**Crée :** `components/development/` : `PlanReadView`, `ReviewSheet`, `MyPlanPanel`, `PlayerNotificationSettings`. **Modifie :** `PlayerDetailView.tsx`, `(player-tabs)/profile.tsx`, `(player-tabs)/_layout.tsx`, `app/_layout.tsx`, `player-settings.tsx`.

- « Ma fiche » : segments Mon plan, Mes stats, Santé.
- La lecture directe de `player_events` disparaît de l'espace joueur, et la section Événements avec elle.
- Pastille sur l'onglet, ouverture depuis la notification, deux réglages pour couper les alertes.

- [x] **Étape 1.** Appliquer `tache3-joueur-mobile.patch` avec la même commande que la tâche 2.
- [x] **Étape 2.** `tsc` à 0 erreur.
- [ ] **Étape 3.** Simulateur, compte joueur sans plan : état vide, stats et santé inchangées, « Signaler une douleur » présent.

## Tâche 4 : espace staff mobile et iPad

**Correctif :** `tache4-staff-mobile.patch`

**Crée :** `components/development/` : `PlanEditor`, `CycleFormSheet`, `PlanSummaryCard`. Écrans `squad/cycle.tsx` et `squad/plan.tsx`. **Modifie :** `squad/_layout.tsx`, `squad/index.tsx`, `squad/[playerId].tsx`.

- [x] **Étape 1.** Appliquer `tache4-staff-mobile.patch`, puis `tsc` à 0 erreur.
- [ ] **Étape 2.** Simulateur, avec un joueur de test lié à un compte, parcours complet :
  1. Effectif, « Cycle en cours », créer un cycle A + B.
  2. Préparer un plan. Chronométrer : moins de 5 minutes. Le bouton d'ajout disparaît au deuxième axe.
  3. Quitter et revenir : le brouillon est intact. Côté joueur : rien.
  4. Partager. Côté joueur : notification, lecture, « J'ai lu mon plan ».
  5. Ouvrir le point. Avis du joueur, puis du staff : l'avis du joueur n'apparaît qu'ensuite. Publier.
  6. Ouvrir le bilan, avis, publication, décision par axe, terminer.
  7. Cycle suivant, « Reprendre le précédent » : seul l'axe « Poursuivre » revient.
- [x] **Étape 3.** Couper le réseau pendant une saisie : « Non enregistré », « Réessayer » fonctionne, la sortie demande confirmation.
- [x] **Étape 4.** Clair et sombre, iPhone et iPad, plus grande taille de texte.

## Tâche 5 : web

**Correctif :** `tache5-web.patch`

**Crée :** `lib/tactics/principles.ts`, `lib/developmentCycle.ts`, `lib/services/developmentPlansService.ts`, `hooks/usePlanSaver.ts`, `hooks/useUnsavedGuard.ts` (confirmation avant de quitter une saisie non enregistrée), `components/development/` (`fields`, `PlanDocument`, `ReviewForm`, `PlanForm`, `CycleForm`), `player/profile/MyPlanPanel.tsx`, `manager/squad/cycle/page.tsx`, `manager/squad/[playerId]/plan/page.tsx`. **Modifie :** l'effectif (bouton « Cycle en cours ») et les deux fiches joueur.

- [x] **Étape 1.** Appliquer `tache5-web.patch`, puis `npx tsc --noEmit` à la racine : 0 erreur.
- [x] **Étape 2.** Compte joueur : « Mon plan » en haut, plus de section Événements.
- [x] **Étape 3.** Compte staff : reprendre le parcours en 7 points de la tâche 4 sur le web.
- [x] **Étape 4.** Même plan ouvert sur iPad et sur le web, modifié des deux côtés : le second enregistrement affiche « Ce plan a été modifié ailleurs ».
- [ ] **Étape 5.** Aperçu avant impression : ni note du staff, ni boutons, ni menu.

## Tâche 6 : publier

- [x] **Préalable.** Les deux erreurs de build existantes sont corrigées : `app/p/[code]/page.tsx` et `app/webapp/share/content/page.tsx`.
- [ ] **Étape 1.** Ordre : base, web, puis mobile. Aucun module natif ajouté.
- [ ] **Étape 2.** Commits par tâche, si Robin le demande.
- [ ] **Étape 3.** Premier cycle réel sur 2 ou 3 joueurs de la B avant tout le groupe.

## Critères de la spec

| Critère | Preuve |
|---|---|
| Troisième axe refusé | `test.sql`, et contrainte de la table |
| Note staff, plan d'un autre et brouillon illisibles par le joueur | `test.sql`, 6 scénarios |
| Avis du joueur masqué au coach qui n'a pas donné le sien | `test.sql`, y compris par l'écart de la vue du cycle |
| Plan saisi en moins de 5 minutes | Tâche 4, à mesurer |

## État des vérifications

**Fait :** migration exécutée deux fois et 50 scénarios passés ; trois erreurs introduites exprès, toutes détectées ; correctifs appliqués dans l'ordre à une copie du dépôt, `tsc` à 0 erreur à chaque tâche.

**Fait sur le web, dans un navigateur**, contre la vraie migration dans un Postgres en mémoire, avec un compte staff et un compte joueur : création du cycle, saisie, enregistrement automatique, plan incomplet refusé, coupure réseau et reprise, conflit entre deux coachs, partage, lecture, avis croisés, publication, bilan, clôture, reprise du seul axe « Poursuivre », dates décalées. Contrôlé à 375 px et en sombre.

**Fait sur mobile, le 2026-12-28**, dans le simulateur contre la même base jetable. iPad Air 11 : cycle A + B, saisie, choix du principe, partage, coupure réseau, point à mi-parcours, clair et sombre. iPhone 17e : lecture et avis du joueur, réglages d'alerte, écart signalé au staff, publication, bilan, décision, clôture, plan incomplet refusé, clavier affiché, très grande taille de texte.

**Corrigé pendant ce passage, après application des correctifs.** Le code du dépôt fait foi, les fichiers `.patch` ne contiennent pas ces changements :
- La note du staff se perdait sans prévenir si on quittait l'écran hors ligne. Elle s'enregistre maintenant toute seule et la sortie demande confirmation, sur mobile et sur le web (`useStaffNote.ts`).
- Sur iPhone, le clavier recouvrait la note : option `form` ajoutée à `components/ui/Screen.tsx`, inactive ailleurs.
- « Ouvrir le point à mi-parcours pour ce joueur » était trop long pour l'iPhone : libellé raccourci.

**Pas fait :**
- Mobile : espace d'un joueur sans plan, carte du plan dans la fiche joueur, cycle suivant avec reprise de l'axe (vérifié sur le web), conflit entre deux appareils, Android.
- Notification reçue sur un vrai téléphone, temps de saisie réel d'un plan (moins de 5 minutes attendu).
- Aperçu avant impression sur le web.
- Les tests SQL tournent sur Postgres 16 avec un schéma réduit ; la production est en 15.8.

**Limite connue, antérieure à ce lot :** le bouton commun de l'app a une hauteur fixe et une seule ligne. En très grande taille de texte, son libellé est coupé partout dans l'app.

## Hors de ce lot

`player_events` (entretiens, blessures, sanctions) accepte l'écriture par un `viewer` : ses policies utilisent `has_player_access`, une garde de lecture. `has_player_write_access`, créée ici, permet de le corriger dans une migration à part.
