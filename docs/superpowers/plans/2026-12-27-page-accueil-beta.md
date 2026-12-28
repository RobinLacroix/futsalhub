# Lot 0 : page d'accueil de la bêta. Plan d'implémentation

> **Exécution :** tâche par tâche, en session. Pas de suite de tests dans ce dépôt : `tsc` et contrôle à l'écran.

**But :** chaque affirmation de la page correspond à une fonction qui existe, aucun lien ne mène à `#`, lecture correcte à 375 px.

**Spec :** [§12](../specs/2026-12-27-suivi-individuel-semaine-staff-design.md)

**Code prêt :** [lot0.patch](2026-12-27-page-accueil-beta/lot0.patch), un seul fichier, `app/landingpage/page.tsx`. Écrit et contrôlé dans une copie du dépôt, appliqué le 2026-12-28.

## Ce qui change

| Zone | Après |
|---|---|
| Menu | Fonctionnalités, Démo, Questions. « Se connecter » ajouté au menu mobile, où il manquait |
| Boutons | Un seul libellé : « Rejoindre la bêta » |
| Haut de page | Pastilles et « 500+ coachs » retirés. « En bêta avec un club de R1 Île-de-France. Gratuit pendant la bêta. » |
| Fonctionnalités | Icônes Lucide. « +100 exercices », « Templates réutilisables » et « Android » retirés |
| Bandeau de chiffres | « Conçu et utilisé chaque semaine dans un club de R1 Île-de-France. » |
| Démo | Mention « Équipes, joueurs et chiffres d'exemple » : l'écran montre un score fictif |
| Tarifs | Remplacés par « Gratuit pendant la bêta » |
| Questions | Hors ligne, import et prix réécrits selon l'existant |
| Pied de page | Réseaux, Roadmap, Changelog, CGU et mentions retirés. Confidentialité mène à `/privacy` |

**Nom du club :** la constante `CLUB_NAME` vaut `null`. Une fois les deux accords obtenus, la remplacer par `'Paris XIV Futsal'` : le bandeau devient « … au Paris XIV Futsal. »

**Support par email :** l'adresse figure déjà sur `/privacy`. Elle n'est pas recopiée sur l'accueil.

## Tâche 1 : appliquer

- [x] **Étape 1.** Vérifier que le fichier n'a pas bougé : `git status --short app/landingpage` ne renvoie rien.
- [x] **Étape 2.** Depuis la racine de l'app web, simuler puis appliquer :

```bash
patch -p1 --dry-run --forward < docs/superpowers/plans/2026-12-27-page-accueil-beta/lot0.patch
```

```bash
patch -p1 --forward < docs/superpowers/plans/2026-12-27-page-accueil-beta/lot0.patch
```

- [x] **Étape 3.** `npx tsc --noEmit` : 0 erreur.

## Tâche 2 : contrôler

- [x] **Étape 1.** Aucun reste. Cette commande ne doit rien afficher :

```bash
grep -nE 'href="#"|500\+|98%|24/7|14 jours|Roadmap' app/landingpage/page.tsx
```

- [x] **Étape 2.** À 375 px puis en grand écran : menu ouvert et fermé, les trois ancres, les questions, le lien Confidentialité.
- [ ] **Étape 3.** Commit, si Robin le demande : `fix(landing): page conforme à la bêta réelle`.

## Déjà contrôlé dans la copie

`tsc` à 0 erreur. À 375 px : pas de défilement horizontal, 0 lien mort sur 14. Contrôlé aussi en 1280 px, menu ouvert compris, dans le dépôt.

## Reste à Robin

1. Accord personnel et accord du club pour écrire « Paris XIV Futsal ».
2. Informations d'éditeur, pour des mentions légales avant l'ouverture à des clubs externes.
