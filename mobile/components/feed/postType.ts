import type { TeamFeedPostType } from '../../types';

/** Émoji affiché devant l'auteur pour les posts système. Rien pour un post manuel. */
export const postTypeEmoji = (type: TeamFeedPostType): string | null => {
  switch (type) {
    case 'birthday': return '🎂';
    case 'convocation': return '📋';
    case 'planning': return '🗓️';
    case 'video': return '🎬';
    default: return null;
  }
};

export const linkButtonLabel = (type: TeamFeedPostType, linkUrl?: string | null): string => {
  if (type !== 'video') return 'Voir';
  if (linkUrl?.startsWith('shared-content:')) return 'Ouvrir le fichier';
  if (linkUrl && !/youtube\.com|youtu\.be/.test(linkUrl)) return 'Ouvrir le lien';
  return 'Voir la vidéo';
};
