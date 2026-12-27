import { Alert, Linking } from 'react-native';
import {
  getSharedContent,
  getSharedContentForPlayer,
  getSharedFileUrl,
  logSharedContentView,
} from '../../lib/services/sharedContent';

/** Préfixe posé par share_video_to_feed sur link_url pour un fichier uploadé (pas d'URL stable : le lien signé expire). */
const SHARED_CONTENT_PREFIX = 'shared-content:';

export type FeedViewer = 'staff' | 'player';

/** Ouvre le fichier d'un contenu partagé : retrouve la ligne, puis génère une URL signée fraîche. */
async function openSharedFile(contentId: string, viewer: FeedViewer, teamId: string) {
  try {
    const items = viewer === 'staff' ? await getSharedContent(teamId) : await getSharedContentForPlayer('');
    const item = items.find((i) => i.id === contentId);
    if (!item?.file_path) {
      Alert.alert('Contenu indisponible', 'Ce fichier a été supprimé de la bibliothèque.');
      return;
    }
    logSharedContentView(item.id);
    await Linking.openURL(await getSharedFileUrl(item.file_path));
  } catch (e) {
    Alert.alert('Ouverture impossible', e instanceof Error ? e.message : String(e));
  }
}

/** Ouvre la cible d'un lien de post : route in-app, contenu partagé (fichier) ou URL externe. */
export function openFeedLink(
  url: string,
  opts: { push: (route: never) => void; viewer: FeedViewer; teamId: string },
) {
  if (url.startsWith(SHARED_CONTENT_PREFIX)) {
    void openSharedFile(url.slice(SHARED_CONTENT_PREFIX.length), opts.viewer, opts.teamId);
  } else if (url.startsWith('/')) {
    opts.push(url as never);
  } else {
    Linking.openURL(url).catch((e) => {
      Alert.alert('Ouverture impossible', e instanceof Error ? e.message : String(e));
    });
  }
}
