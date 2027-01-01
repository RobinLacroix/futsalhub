/** Détails du rapport de match, ouverts depuis les briques. Réservés au staff. */

import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { haptics } from '../../lib/design/haptics';
import { conversionRate, type MatchReport, type PlayerLine, type SeasonAverage, type Totals } from '../../lib/matchReport';
import type { MatchEvent } from '../../types';
import { abbrevName } from '../analytics/playerStats';
import { DataTable, Panel, decimal, percent, signed, useSides, type Column } from '../analytics/dashboardUi';
import { AssistDuosTable, OnOffTable, PowerPlayTable, hasAssistDuos, hasPowerPlay, type InsightColors } from '../charts/MatchInsights';
import { MomentumChart } from '../charts/MomentumChart';
import { Muted } from '../dashboard/bricks';
import { useOpenPlayer } from '../players/PlayerLink';
import { Button, Sheet, Text } from '../ui';

const short = (v: number) => (Number.isInteger(v) ? String(v) : decimal(v));

// ─── Notes du staff ───────────────────────────────────────────────────────────

const NOTES = Array.from({ length: 20 }, (_, i) => (i + 1) / 2);

interface NoteProps { notes: Record<string, number>; onNote: (playerId: string, note: number | null) => void; canEdit: boolean }

/** Note d'un joueur, de 0,5 à 10. Enregistrée au toucher. */
function NoteSheet({ player, notes, onNote, canEdit, onClose }: NoteProps & { player: { id: string; name: string } | null; onClose: () => void }) {
  const c = useTheme().theme.colors;
  const openPlayer = useOpenPlayer();
  const value = player ? notes[player.id] ?? null : null;
  const pick = (note: number | null) => { if (!player) return; haptics.select(); onNote(player.id, note); onClose(); };
  return (
    <Sheet visible={player !== null} onClose={onClose} title={player?.name} subtitle="Note du staff, jamais visible par les joueurs">
      {canEdit && (
        <View style={styles.grid}>
          {NOTES.map((n) => {
            const active = n === value;
            return (
              <Pressable
                key={n} onPress={() => pick(n)} accessibilityRole="button" accessibilityLabel={`Note ${short(n)} sur 10`} accessibilityState={{ selected: active }}
                style={({ pressed }) => [styles.note, { backgroundColor: active ? c.accent.fill : c.bg.sunken, opacity: pressed ? 0.6 : 1 }]}
              >
                <Text variant="headline" tone={active ? 'onFill' : 'primary'} numeric>{short(n)}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
      {canEdit && value !== null && <Button label="Effacer la note" variant="secondary" block onPress={() => pick(null)} />}
      <Button label="Ouvrir la fiche du joueur" variant="ghost" block onPress={() => { onClose(); if (player) openPlayer(player.id); }} />
    </Sheet>
  );
}

const noteCell = (note: number | undefined) => (note === undefined ? { text: 'Noter' } : { text: short(note), bold: true });

export function PlayersDetail({ report, ratings, ...note }: NoteProps & { report: MatchReport; ratings: Record<string, number> }) {
  const c = useTheme().theme.colors;
  const [open, setOpen] = useState<PlayerLine | null>(null);
  const number = (head: string, width: number, value: (p: PlayerLine) => number): Column<PlayerLine> => ({ head, width, cell: value, sort: value });
  const columns: Column<PlayerLine>[] = [
    { head: 'Min', width: 46, cell: (p) => Math.round(p.seconds / 60), sort: (p) => p.seconds },
    number('Buts', 50, (p) => p.goals), number('Passes', 58, (p) => p.assists), number('Cadrés', 60, (p) => p.onTarget), number('Non cadrés', 60, (p) => p.offTarget),
    number('Récup.', 58, (p) => p.recoveries), number('Pertes', 58, (p) => p.losses), number('B+', 42, (p) => p.goalsFor), number('B-', 42, (p) => p.goalsAgainst),
    { head: '+/-', width: 46, cell: (p) => signed(p.goalsFor - p.goalsAgainst), sort: (p) => p.goalsFor - p.goalsAgainst },
    number('Cartons', 62, (p) => p.yellow + p.red),
    { head: 'Note', width: 50, cell: (p) => (ratings[p.id] === undefined ? '—' : decimal(ratings[p.id])), sort: (p) => ratings[p.id] ?? null },
    { head: 'Staff', width: 58, cell: (p) => ({ color: c.accent.default, ...noteCell(note.notes[p.id]) }), sort: (p) => note.notes[p.id] ?? null },
  ];
  return (
    <View style={styles.stack}>
      <Muted>Touche un joueur pour le noter. Notes du staff : jamais visibles par les joueurs.</Muted>
      <DataTable
        rows={report.players} rowKey={(p) => p.id} empty="Aucun joueur." rowHeight={44} initialSort="Min" columns={columns}
        lead={{ head: 'Joueur', width: 128, sort: (p) => p.name, render: (p) => <Text variant="callout" weight="600" numberOfLines={1}>{abbrevName(p.name)}</Text> }}
        onPressRow={setOpen} rowLabel={(p) => `${p.name}, noter ou ouvrir la fiche`}
      />
      <NoteSheet player={open} onClose={() => setOpen(null)} {...note} />
    </View>
  );
}

/** Match non suivi en direct : il reste les notes du staff sur les convoqués. */
export function NotesOnly({ players, ...note }: NoteProps & { players: { id: string; name: string }[] }) {
  const c = useTheme().theme.colors;
  const [open, setOpen] = useState<{ id: string; name: string } | null>(null);
  return (
    <Panel title="Notes du staff" hint="Jamais visibles par les joueurs">
      {players.length === 0 && <Muted>Aucun joueur convoqué sur ce match.</Muted>}
      {players.map((p) => (
        <Pressable key={p.id} onPress={() => setOpen(p)} accessibilityRole="button" accessibilityLabel={`${p.name}, noter`} style={({ pressed }) => [styles.noteRow, { borderTopColor: c.border.subtle, opacity: pressed ? 0.5 : 1 }]}>
          <Text variant="body" style={styles.flex}>{p.name}</Text>
          <Text variant="callout" weight="600" tone="accent" numeric>{noteCell(note.notes[p.id]).text}</Text>
        </Pressable>
      ))}
      <NoteSheet player={open} onClose={() => setOpen(null)} {...note} />
    </Panel>
  );
}

// ─── Associations ─────────────────────────────────────────────────────────────

export function LineupsDetail({ report, events }: { report: MatchReport; events: MatchEvent[] }) {
  const c = useTheme().theme.colors;
  const nameById = new Map(report.players.map((p) => [p.id, abbrevName(p.name)]));
  const nameOf = (id: string) => nameById.get(id) ?? null;
  const colors: InsightColors = { text: c.text.primary, muted: c.text.secondary, line: c.border.strong, surface: c.bg.surface, positive: c.positive.default, negative: c.negative.default, accent: c.accent.default };
  const matches = [events];
  return (
    <View style={styles.stack}>
      <Muted>Un seul match : des pistes à confirmer sur la saison.</Muted>
      <DataTable
        rows={report.lineups} rowKey={(l) => l.key} empty="Compositions non saisies pendant ce match." rowHeight={56} initialSort="Min"
        lead={{ head: 'Quatuor', width: 170, render: (l) => <Text variant="caption" weight="600" numberOfLines={2}>{l.playerIds.map((id) => nameById.get(id) ?? '?').join(', ')}</Text> }}
        columns={[
          { head: 'Min', width: 48, cell: (l) => short(Math.round(l.seconds / 6) / 10), sort: (l) => l.seconds },
          { head: 'Buts', width: 52, cell: (l) => ({ text: `${l.goalsFor}-${l.goalsAgainst}`, bold: true, color: l.goalsFor === l.goalsAgainst ? undefined : l.goalsFor > l.goalsAgainst ? c.positive.default : c.negative.default }), sort: (l) => l.goalsFor - l.goalsAgainst },
          { head: 'Tirs pour', width: 54, cell: (l) => l.shotsFor, sort: (l) => l.shotsFor },
          { head: 'Tirs contre', width: 58, cell: (l) => l.shotsAgainst, sort: (l) => l.shotsAgainst },
        ]}
      />
      {hasAssistDuos(matches) && <Panel title="Duos passeur et buteur"><AssistDuosTable matches={matches} colors={colors} nameOf={nameOf} /></Panel>}
      {hasPowerPlay(matches) && <Panel title="Jeu à 5"><PowerPlayTable matches={matches} colors={colors} /></Panel>}
      {report.lineups.length > 0 && <Panel title="Avec et sans le joueur"><OnOffTable matches={matches} colors={colors} nameOf={nameOf} /></Panel>}
    </View>
  );
}

// ─── Déroulé et efficacité ────────────────────────────────────────────────────

export function FlowDetail({ report, season, events, opponent }: { report: MatchReport; season: SeasonAverage | null; events: MatchEvent[]; opponent: string }) {
  const c = useTheme().theme.colors;
  const { us, them } = useSides();
  const n = (v: number) => short(Math.round(v * 10) / 10);
  const rows: [string, (t: Totals) => string][] = [
    ['Nos tirs', (t) => n(t.us.shots)], ['Nos cadrés', (t) => n(t.us.onTarget)], ['Nos buts', (t) => n(t.us.goals)], ['Cadrés convertis', (t) => percent(conversionRate(t.us))],
    ['Tirs adverses', (t) => n(t.them.shots)], ['Cadrés adverses', (t) => n(t.them.onTarget)], ['Buts adverses', (t) => n(t.them.goals)], ['Adverses convertis', (t) => percent(conversionRate(t.them))],
    ['Récupérations', (t) => n(t.recoveries)], ['Pertes', (t) => n(t.losses)],
  ];
  const column = (head: string, t: Totals | null, bold = false) => ({ head, width: 58, cell: ([, cell]: (typeof rows)[number]) => ({ text: t ? cell(t) : '—', bold }) });
  return (
    <View style={styles.stack}>
      <Panel title="Temps forts" hint="Qui pousse, minute par minute">
        <MomentumChart events={events} teamName="Nous" opponentName={opponent} usColor={us} opponentColor={them} gridColor={c.chartGrid} textColor={c.text.secondary} height={170} />
      </Panel>
      <DataTable
        rows={rows} rowKey={([label]) => label} empty="" rowHeight={40}
        lead={{ head: 'Par période', width: 128, render: ([label]) => <Text variant="callout" weight="600" numberOfLines={1}>{label}</Text> }}
        columns={[column('1re', report.halves[0]), column('2e', report.halves[1]), column('Match', report.total, true), column('Saison', season)]}
      />
      {season && <Muted>Saison : moyenne des {season.matches} autres matchs suivis en direct.</Muted>}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  stack: { gap: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  note: { flexBasis: '17%', flexGrow: 1, height: 48, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  noteRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44, borderTopWidth: StyleSheet.hairlineWidth },
});
