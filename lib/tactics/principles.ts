/**
 * Nomenclature de jeu du club : 49 concepts, source `context/futsal.md`.
 * Fichier IDENTIQUE en web (`lib/tactics/principles.ts`) et en mobile
 * (`mobile/lib/tactics/principles.ts`) : modifier les deux ensemble.
 * La base stocke le libellé en texte, une valeur hors liste reste valide.
 */
export const PRINCIPLE_GROUPS = [
  {
    label: 'Moyens offensifs',
    items: ['Écran', 'Bloc', 'Diagonale', 'Parallèle', 'Une-deux', 'Passe et va', 'Coupe', 'Coupe de ligne',
      'Porte arrière', 'Talonade', 'Alignement horizontal', 'Alignement vertical'],
  },
  {
    label: 'Principes offensifs',
    items: ['Ouvrir le jeu', 'Menacer le dos', 'Se démarquer', 'Jeu entre lignes', 'Accompagner',
      'Forte pression forte aide', 'Vitesse et direction sans ballon', 'Agrandir le but', "Attaquer l'espace",
      'Accélérer le jeu', "Masquer l'intention", 'Chercher le tir', 'Voyager avec le ballon',
      'Créer une supériorité', 'Verticaliser', "Gagner l'axe", 'Ballon en mouvement', 'Finir les actions',
      'Couper et libérer sous pression'],
  },
  {
    label: 'Moyens défensifs',
    items: ['Couverture', 'Saut défensif', 'Change défensif', "Rentrer dans le cercle d'intervention"],
  },
  {
    label: 'Principes défensifs',
    items: ['Fermer la ligne de passe', "Fermer l'axe côté opposé", 'Pression porteur', 'Triangle de perception',
      "Orienter l'adversaire", 'Côté fort / côté faible', 'Ralentir la progression et les courses'],
  },
  {
    label: 'Notions du référentiel',
    items: ['3 solutions permanentes', 'Occuper le second poteau', 'Limiter les touches', 'Fixer la défense',
      'Occuper les 3 couloirs', 'Ballon pressé / pas pressé', 'Contre-pressing'],
  },
] as const;

export const PRINCIPLES: readonly string[] = PRINCIPLE_GROUPS.flatMap((g) => [...g.items]);
