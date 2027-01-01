/** PDF pour les joueurs : mot du staff, points affichés, puis envoi ou partage dans l'espace joueur. */

import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import * as Sharing from 'expo-sharing';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '../../contexts/ThemeContext';
import type { MatchReport, SeasonAverage, Takeaway } from '../../lib/matchReport';
import { buildPlayerReportHtml, playerReportFileName, playerReportTitle } from '../../lib/matchReportPdf';
import { getClubIdentity } from '../../lib/services/clubs';
import { createSharedFile } from '../../lib/services/sharedContent';
import { creerPdf } from '../../lib/sessionSheet/exportSessionPdf';
import type { Match, Team } from '../../types';
import { Notice } from '../sessions/sessionUi';
import { Button, Input, Sheet, Text } from '../ui';

const MAX_MESSAGE = 400;

export function PlayerPdfSheet({ visible, onClose, match, report, season, takeaways, team, canShare }: {
  visible: boolean; onClose: () => void; match: Match; report: MatchReport; season: SeasonAverage | null; takeaways: Takeaway[]; team: Team | undefined; canShare: boolean;
}) {
  const c = useTheme().theme.colors;
  const [message, setMessage] = useState('');
  const [excluded, setExcluded] = useState<string[]>([]);
  const [busy, setBusy] = useState<'send' | 'share' | null>(null);
  const [shared, setShared] = useState(false);
  const clubId = team?.club_id;

  const run = async (kind: 'send' | 'share') => {
    setBusy(kind);
    try {
      const club = clubId ? await getClubIdentity(clubId).catch(() => null) : null;
      const name = playerReportFileName(match);
      const uri = await creerPdf(buildPlayerReportHtml({
        match, report, season, team: team?.name ?? '', club: club?.name ?? null, logo: club?.logo_url ?? null,
        points: takeaways.filter((t) => !excluded.includes(t.title)), message,
      }), 'portrait', name);
      if (kind === 'send') await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: playerReportTitle(match) });
      else if (team && clubId) {
        await createSharedFile({ clubId, teamId: team.id, title: `Rapport de match : ${playerReportTitle(match)}`, file: { uri, name, mimeType: 'application/pdf' } });
        setShared(true);
      }
    } catch (e) {
      Alert.alert(kind === 'share' ? 'Le partage a échoué' : 'Le PDF n’a pas pu être créé', e instanceof Error ? e.message : undefined);
    } finally { setBusy(null); }
  };
  const confirmShare = () => Alert.alert('Partager à l’équipe ?', `Tous les joueurs de ${team?.name} verront ce PDF dans leur espace.`, [
    { text: 'Annuler', style: 'cancel' },
    { text: 'Partager', onPress: () => void run('share') },
  ]);

  return (
    <Sheet visible={visible} onClose={onClose} title="PDF pour les joueurs" subtitle="Une page A4, stats de chaque joueur et pertes comprises. Ni notes, ni avis du staff.">
      {report.checks.length > 0 && <Notice tone="warning"><Text variant="callout" style={styles.flex}>À corriger avant d&apos;envoyer : {report.checks.join('. ')}.</Text></Notice>}
      <Input label="Le mot du staff" optional value={message} onChangeText={setMessage} maxLength={MAX_MESSAGE} multiline inputStyle={styles.message} />
      {takeaways.length > 0 && (
        <View>
          <Text variant="callout" weight="600" tone="secondary">Points affichés</Text>
          {takeaways.map((t) => {
            const on = !excluded.includes(t.title);
            return (
              <Pressable
                key={t.title} onPress={() => setExcluded((all) => (on ? [...all, t.title] : all.filter((x) => x !== t.title)))}
                accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={t.forPlayers} style={styles.point}
              >
                <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? c.accent.default : c.text.secondary} />
                <Text variant="callout" style={styles.flex}>{t.forPlayers}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
      <Button label="Envoyer ou enregistrer" icon="share-outline" block loading={busy === 'send'} disabled={busy !== null} onPress={() => void run('send')} />
      {shared
        ? <Text variant="callout" tone="positive">Partagé : les joueurs le trouvent dans leur espace, rubrique contenus.</Text>
        : canShare && clubId && <Button label="Partager à l'équipe" icon="people-outline" variant="secondary" block loading={busy === 'share'} disabled={busy !== null} onPress={confirmShare} />}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  message: { minHeight: 88, paddingTop: 12, textAlignVertical: 'top' },
  point: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
});
