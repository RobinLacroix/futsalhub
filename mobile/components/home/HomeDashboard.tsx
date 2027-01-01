/**
 * Accueil staff : la prochaine échéance, ce qui demande une action, l'état du groupe.
 * Chaque brique ouvre l'écran correspondant. Jumeau web : `app/webapp/components/home/HomeDashboard.tsx`.
 */

import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '../../contexts/ThemeContext';
import { AVAILABILITY_META, GROUP_LABELS, GROUP_ORDER, countByGroup, groupOf, infirmary, resolveRoster, type AvailabilityGroup, type AvailabilityRow } from '../../lib/availability';
import type { ThemeColors } from '../../lib/design/tokens';
import type { MatchPlayerRating, Player } from '../../types';
import { STAFF_NOTIFICATIONS, isOver, type HomeBriefing, type HomeEvent, type HomeMatch } from '../../hooks/useHomeBriefing';
import { BAND_MUTED, BandFigure, BandFrame, Block, Brick, Figure, Line, Muted, ShareBar, useBandColors, type LayoutSize } from '../dashboard/bricks';
import { WellnessTile } from '../performance/PerformanceDashboard';
import { editorRoute } from '../sessions/sessionUi';
import { Button, Text } from '../ui';

const DAY = 24 * 60 * 60 * 1000;
const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
/** Jours calendaires entre deux dates. L'arrondi absorbe les changements d'heure. */
const daysBetween = (from: Date, to: Date) => Math.round((midnight(to).getTime() - midnight(from).getTime()) / DAY);
const time = (d: Date) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const shortDay = (d: Date) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const longDay = (d: Date) => d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;
const decimal = (v: number) => v.toFixed(1).replace('.', ',');
const eventRoute = (e: Pick<HomeEvent, 'kind' | 'id'>) => (e.kind === 'match' ? `/(tabs)/calendar/matchDetail/${e.id}` : `/(tabs)/calendar/training/${e.id}`);

function relativeDay(date: Date, now = new Date()): string {
  const d = daysBetween(now, date);
  if (d === 0) return "aujourd'hui";
  if (d === 1) return 'demain';
  if (d === -1) return 'hier';
  return d > 0 ? `dans ${d} jours` : `il y a ${-d} jours`;
}

type Result = 'V' | 'N' | 'D';
const resultOf = (m: HomeMatch): Result => (m.score_team > m.score_opponent ? 'V' : m.score_team < m.score_opponent ? 'D' : 'N');
const RESULT_LABELS: Record<Result, string> = { V: 'Victoire', N: 'Nul', D: 'Défaite' };
const matchTitle = (m: HomeMatch) => m.title || m.opponent_team || 'Match';
const groupTones = (c: ThemeColors): Record<AvailabilityGroup, string> => ({ apte: c.positive.default, reprise: c.warning.default, absent: c.negative.default });

/** Écran ouvert depuis l'accueil. Les routes typées ne couvrent pas les chemins construits. */
function useGo() {
  const router = useRouter();
  return (route: string) => router.push(route as never);
}

export function HomeDashboard({ briefing, size, canEdit, feedCount }: { briefing: HomeBriefing; size: LayoutSize; canEdit: boolean; feedCount: number }) {
  const go = useGo();
  const { events, played, players, availability, loadRows, ratings, notifications } = briefing;
  const last = played[0];

  const next = <NextEventBlock events={events} players={players} availability={availability} canEdit={canEdit} size={size} />;
  const shortcuts = (
    <View style={styles.row}>
      <Shortcut icon="chatbubbles-outline" label="Fil d'équipe" count={feedCount} onPress={() => go('/(tabs)/feed')} />
      <Shortcut icon="videocam-outline" label="Tracker" onPress={() => go('/(tabs)/tracker')} />
    </View>
  );
  const todo = <TodoBlock notifications={notifications} onOpen={(type) => go(`/(tabs)/notifications${type ? `?type=${type}` : ''}`)} />;
  const squad = <AvailabilityTile players={players} rows={availability} onOpen={() => go('/(tabs)/performance?detail=disponibilite')} />;
  const lastMatch = <LastMatchTile match={last} ratings={ratings} players={players} onOpen={() => go(last ? `/(tabs)/tracker/match-report/${last.id}` : '/(tabs)/calendar')} />;
  const form = <FormTile played={played} onOpen={() => go('/(tabs)/analyse')} />;
  const wellness = loadRows && <WellnessTile rows={loadRows} onOpen={() => go('/(tabs)/performance?detail=charge')} />;

  if (size === 'wide') {
    return (
      <View style={styles.row}>
        <View style={styles.main}>
          {next}
          <View style={styles.row}><View style={styles.share}>{lastMatch}</View><View style={styles.share}>{form}</View></View>
        </View>
        <View style={styles.aside}>{shortcuts}{todo}{squad}{wellness}</View>
      </View>
    );
  }
  if (size === 'medium') {
    return (
      <View style={styles.stack}>
        {next}
        {shortcuts}
        <View style={styles.row}>
          <View style={styles.share}>{todo}{lastMatch}</View>
          <View style={styles.share}>{squad}{form}</View>
        </View>
        {wellness}
      </View>
    );
  }
  return <View style={styles.stack}>{next}{shortcuts}{todo}{squad}{lastMatch}{form}{wellness}</View>;
}

/** Bandeau : où on en est aujourd'hui, et le bilan de la saison affichée. Toucher le nom change d'équipe. */
export function HomeBand({ name, events, played, size, onChangeTeam }: {
  name: string; events: HomeEvent[]; played: HomeMatch[]; size: LayoutSize;
  /** Absent quand il n'y a qu'une équipe. */
  onChangeTeam?: () => void;
}) {
  const bp = useBandColors();
  const now = new Date();
  // En portrait, nom et chiffres ne tiennent pas sur une ligne : même empilement que le téléphone.
  const wide = size === 'wide';
  const nextMatch = events.find((e) => e.kind === 'match' && !isOver(e.date));
  const toMatch = nextMatch ? daysBetween(now, nextMatch.date) : null;
  const phase = toMatch === null ? null : toMatch <= 0 ? 'jour de match' : `J-${toMatch} avant ${nextMatch!.title}`;
  const count = (r: Result) => played.filter((m) => resultOf(m) === r).length;
  const perMatch = (key: 'score_team' | 'score_opponent') => decimal(played.reduce((sum, m) => sum + (m[key] ?? 0), 0) / played.length);
  return (
    <BandFrame size={wide ? 'wide' : 'phone'}>
      <Pressable
        onPress={onChangeTeam} disabled={!onChangeTeam}
        accessibilityRole={onChangeTeam ? 'button' : undefined}
        accessibilityLabel={onChangeTeam ? `Équipe active ${name}. Toucher pour changer` : undefined}
        style={({ pressed }) => [wide && styles.shrink, pressed && { opacity: 0.6 }]}
      >
        <View style={styles.teamRow}>
          <Text variant="title" color={bp.onBrand} numberOfLines={1} style={styles.shrink}>{name}</Text>
          {onChangeTeam && (
            <View style={[styles.change, { backgroundColor: bp.onBrandFill }]}>
              <Ionicons name="swap-vertical" size={12} color={bp.onBrand} />
              <Text variant="caption" weight="600" color={bp.onBrand}>Changer</Text>
            </View>
          )}
        </View>
        <Text variant="callout" color={BAND_MUTED}>{[capital(longDay(now)), phase].filter(Boolean).join(', ')}</Text>
      </Pressable>
      {played.length > 0 && (
        <View style={[styles.bandFigures, wide && styles.bandFiguresWide]}>
          <BandFigure value={`${count('V')}-${count('N')}-${count('D')}`} label="V-N-D" />
          <BandFigure value={`${Math.round((count('V') / played.length) * 100)} %`} label="Victoires" />
          <BandFigure value={perMatch('score_team')} label={size === 'phone' ? 'Pour' : 'Buts pour / match'} />
          <BandFigure value={perMatch('score_opponent')} label={size === 'phone' ? 'Contre' : 'Buts contre / match'} />
        </View>
      )}
    </BandFrame>
  );
}

function Shortcut({ icon, label, count = 0, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; count?: number; onPress: () => void }) {
  const c = useTheme().theme.colors;
  return (
    <Pressable
      onPress={onPress} accessibilityRole="button" accessibilityLabel={count > 0 ? `${label}, ${count} non lus` : label}
      style={({ pressed }) => [styles.shortcut, { backgroundColor: pressed ? c.bg.sunken : c.bg.surface, borderColor: c.border.subtle }]}
    >
      <Ionicons name={icon} size={18} color={c.accent.default} />
      <Text variant="callout" weight="600" numberOfLines={1} style={styles.shrink}>{label}</Text>
      {count > 0 && <View style={[styles.count, { backgroundColor: c.accent.fill }]}><Text variant="caption" weight="700" tone="onFill" numeric>{count}</Text></View>}
    </Pressable>
  );
}

/** Le grand bloc : le prochain rendez-vous, match ou séance, et la semaine autour. */
function NextEventBlock({ events, players, availability, canEdit, size }: { events: HomeEvent[]; players: Player[]; availability: AvailabilityRow[] | null; canEdit: boolean; size: LayoutSize }) {
  const go = useGo();
  const upcoming = events.filter((e) => !isOver(e.date));
  const next = upcoming[0];
  const nextMatch = upcoming.find((e) => e.kind === 'match');

  if (!next) {
    const last = events[events.length - 1];
    return (
      <Block style={styles.next}>
        <Text variant="callout" weight="700" accessibilityRole="header">Prochaine échéance</Text>
        <Text variant="title">Rien de programmé</Text>
        <Text variant="callout" tone="secondary">{last ? `Dernier rendez-vous : ${last.title}, ${relativeDay(last.date)}.` : 'Aucun match ni séance sur cette saison.'}</Text>
        <View style={styles.actions}>
          {canEdit ? (
            <>
              <Button label="Nouvelle séance" size="sm" onPress={() => go(editorRoute({}))} />
              <Button label="Nouveau match" size="sm" variant="secondary" onPress={() => go('/(tabs)/calendar/new-match')} />
            </>
          ) : <Button label="Ouvrir le calendrier" size="sm" variant="secondary" onPress={() => go('/(tabs)/calendar')} />}
        </View>
        <Week events={events} anchor={new Date()} />
      </Block>
    );
  }

  const isMatch = next.kind === 'match';
  const record = isMatch && canEdit && daysBetween(new Date(), next.date) <= 0;
  return (
    <Block style={styles.next}>
      <View style={styles.between}>
        <Text variant="callout" weight="700" accessibilityRole="header">{isMatch ? 'Prochain match' : 'Prochaine séance'}</Text>
        <Text variant="callout" weight="600" tone="accent" numeric>{capital(relativeDay(next.date))}, {time(next.date)}</Text>
      </View>
      <View style={styles.tight}>
        <Text variant={size === 'phone' ? 'title' : 'display'}>{next.title}</Text>
        <Text variant="callout" tone="secondary">{[capital(longDay(next.date)), next.competition, next.location].filter(Boolean).join(' · ')}</Text>
      </View>
      <Convoked event={next} players={players} availability={availability} />
      <View style={styles.actions}>
        {record && <Button label="Enregistrer le match" icon="radio-button-on" size="sm" onPress={() => go('/(tabs)/tracker/record')} />}
        {!isMatch && (canEdit || next.sessionId) && <Button label={next.sessionId ? 'Ouvrir la séance' : 'Préparer la séance'} size="sm" onPress={() => go(editorRoute({ sessionId: next.sessionId, entrainement: next.id }))} />}
        <Button label={isMatch ? 'Voir le match' : 'Présences'} size="sm" variant={record || (!isMatch && (canEdit || next.sessionId)) ? 'secondary' : 'primary'} onPress={() => go(eventRoute(next))} />
      </View>
      {nextMatch && nextMatch !== next && (
        <Pressable onPress={() => go(eventRoute(nextMatch))} accessibilityRole="link" hitSlop={10}>
          <Text variant="callout" tone="secondary">Prochain match : <Text variant="callout" weight="700">{nextMatch.title}</Text>, {relativeDay(nextMatch.date)}</Text>
        </Pressable>
      )}
      <Week events={events} anchor={next.date} />
    </Block>
  );
}

/** Qui est convoqué et dans quel état. La base ne connaît pas de « confirmation » : on ne l'invente pas. */
function Convoked({ event, players, availability }: { event: HomeEvent; players: Player[]; availability: AvailabilityRow[] | null }) {
  const c = useTheme().theme.colors;
  const n = event.convokedIds.length;
  if (n === 0) return <Text variant="callout" weight="600" tone="warning">Aucun joueur convoqué pour l'instant</Text>;
  const tones = groupTones(c);
  const roster = new Map(players.map((p) => [p.id, p]));
  const resolved = resolveRoster(event.convokedIds.map((id) => roster.get(id) ?? { id, first_name: '', last_name: '' }), availability ?? []);
  const counts = countByGroup(resolved);
  return (
    <View style={styles.figures}>
      <Figure value={String(n)} label={n > 1 ? 'Convoqués' : 'Convoqué'} />
      {availability && GROUP_ORDER.map((g) => <Figure key={g} value={String(counts[g])} label={GROUP_LABELS[g]} color={counts[g] > 0 ? tones[g] : undefined} />)}
      {event.kind === 'training' && <Figure value={String(event.declaredOut)} label="Absences déclarées" color={event.declaredOut > 0 ? c.warning.default : undefined} />}
    </View>
  );
}

/** Du lundi au dimanche, la semaine du rendez-vous affiché. */
function Week({ events, anchor }: { events: HomeEvent[]; anchor: Date }) {
  const go = useGo();
  const c = useTheme().theme.colors;
  const now = new Date();
  const monday = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - ((anchor.getDay() + 6) % 7));
  return (
    <View style={[styles.week, { borderTopColor: c.border.subtle }]}>
      <Muted>Semaine du {shortDay(monday)}</Muted>
      <View style={styles.days}>
        {WEEKDAYS.map((label, i) => {
          const date = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
          const list = events.filter((e) => daysBetween(date, e.date) === 0);
          const today = daysBetween(now, date) === 0;
          return (
            <View key={label} style={[styles.day, { borderColor: today ? c.accent.default : 'transparent', backgroundColor: list.length > 0 ? c.bg.sunken : undefined }]}>
              <Text variant="caption" tone={list.length > 0 || today ? 'primary' : 'secondary'} accessibilityLabel={`${longDay(date)}${today ? ", aujourd'hui" : ''}`}>{label}</Text>
              <Text variant="caption" weight="700" tone={list.length > 0 || today ? 'primary' : 'secondary'} numeric>{date.getDate()}</Text>
              {list.map((e) => (
                <Pressable key={e.id} onPress={() => go(eventRoute(e))} accessibilityRole="link" accessibilityLabel={`${e.title}, ${time(e.date)}`} hitSlop={{ top: 4, bottom: 10, left: 2, right: 2 }} style={styles.dayEvent}>
                  <Text style={styles.dayLabel} weight="700" color={e.kind === 'match' ? c.accent.default : c.positive.default} numberOfLines={1} maxFontSizeMultiplier={1.2}>{e.kind === 'match' ? 'Match' : 'Séance'}</Text>
                </Pressable>
              ))}
            </View>
          );
        })}
      </View>
    </View>
  );
}

function ResultChip({ result }: { result: Result }) {
  const c = useTheme().theme.colors;
  const [bg, fg] = { V: [c.positive.fill, c.text.onFill], N: [c.bg.sunken, c.text.primary], D: [c.negative.fill, c.text.onFill] }[result];
  return (
    <View style={[styles.chip, { backgroundColor: bg }]} accessible accessibilityLabel={RESULT_LABELS[result]}>
      <Text variant="caption" weight="700" color={fg}>{result}</Text>
    </View>
  );
}

/** Les cinq derniers matchs, du plus récent au plus ancien. */
function FormTile({ played, onOpen }: { played: HomeMatch[]; onOpen: () => void }) {
  const last = played.slice(0, 5);
  return (
    <Brick
      title="Forme" hint={last.length > 1 ? `${last.length} derniers` : undefined} onPress={onOpen} accessibilityHint="Ouvre l'Analyse"
      summary={last.map((m) => `${RESULT_LABELS[resultOf(m)]} ${m.score_team} à ${m.score_opponent}, ${matchTitle(m)}`).join('. ') || 'Aucun match joué cette saison'}
    >
      {last.length === 0 ? <Muted>Aucun match joué cette saison.</Muted> : last.map((m) => (
        <View key={m.id} style={styles.formRow}>
          <ResultChip result={resultOf(m)} />
          <Text variant="callout" numberOfLines={1} style={styles.flex}>{matchTitle(m)}</Text>
          <Muted>{shortDay(new Date(m.date))}</Muted>
          <Text variant="callout" weight="700" numeric style={styles.score}>{m.score_team}-{m.score_opponent}</Text>
        </View>
      ))}
    </Brick>
  );
}

function LastMatchTile({ match, ratings, players, onOpen }: { match?: HomeMatch; ratings: MatchPlayerRating[]; players: Player[]; onOpen: () => void }) {
  if (!match) return <Brick title="Dernier match" summary="Aucun match joué cette saison" onPress={onOpen}><Muted>Aucun match joué cette saison.</Muted></Brick>;
  const nameOf = (id: string) => ratings.find((r) => r.player_id === id)?.player_name ?? players.filter((p) => p.id === id).map((p) => `${p.first_name} ${p.last_name}`)[0];
  const mvp = (match.mvp_player_ids ?? []).map(nameOf).filter(Boolean);
  const best = [...ratings].sort((a, b) => b.rating - a.rating).slice(0, 3);
  return (
    <Brick
      title="Dernier match" hint={shortDay(new Date(match.date))} onPress={onOpen} accessibilityHint="Ouvre le rapport du match"
      summary={[`${RESULT_LABELS[resultOf(match)]} ${match.score_team} à ${match.score_opponent}, ${matchTitle(match)}`, mvp.length > 0 && `MVP ${mvp.join(', ')}`, ...best.map((r) => `${r.player_name} ${decimal(r.rating)}`)].filter(Boolean).join('. ')}
    >
      <View style={styles.formRow}>
        <Text variant="title" numeric>{match.score_team}-{match.score_opponent}</Text>
        <ResultChip result={resultOf(match)} />
        <Text variant="callout" numberOfLines={1} style={[styles.flex, styles.right]}>{matchTitle(match)}</Text>
      </View>
      {mvp.length > 0 && <Text variant="callout" tone="secondary">MVP : <Text variant="callout" weight="700">{mvp.join(', ')}</Text></Text>}
      {best.length === 0 ? <Muted>Match non enregistré dans le tracker : pas de notes.</Muted> : (
        <>
          <Muted>Meilleures notes sur 10</Muted>
          {best.map((r) => <Line key={r.player_id} name={r.player_name} value={decimal(r.rating)} />)}
        </>
      )}
    </Brick>
  );
}

const MAX_OUT = 3;

function AvailabilityTile({ players, rows, onOpen }: { players: Player[]; rows: AvailabilityRow[] | null; onOpen: () => void }) {
  const c = useTheme().theme.colors;
  const resolved = useMemo(() => resolveRoster(players, rows ?? []), [players, rows]);
  const counts = countByGroup(resolved);
  const tones = groupTones(c);
  const out = infirmary(resolved);
  const empty = !rows ? 'Disponibilités non chargées.' : players.length === 0 ? 'Aucun joueur dans cette équipe.' : null;
  return (
    <Brick title="Disponibilité" hint={plural(players.length, 'joueur')} onPress={onOpen} summary={empty ?? GROUP_ORDER.map((g) => `${GROUP_LABELS[g]} ${counts[g]}`).join(', ')}>
      {empty ? <Muted>{empty}</Muted> : (
        <>
          <ShareBar parts={GROUP_ORDER.map((g) => ({ key: g, value: counts[g], color: tones[g] }))} />
          <View style={styles.between}>
            {GROUP_ORDER.map((g) => <Figure key={g} value={String(counts[g])} label={GROUP_LABELS[g]} color={counts[g] > 0 ? tones[g] : undefined} />)}
          </View>
          {out.slice(0, MAX_OUT).map((entry) => (
            <Line key={entry.player.id} name={`${entry.player.first_name} ${entry.player.last_name}`} value={AVAILABILITY_META[entry.status].label} valueColor={tones[groupOf(entry.status)]} />
          ))}
          {out.length > MAX_OUT && <Muted>et {plural(out.length - MAX_OUT, 'autre')}</Muted>}
        </>
      )}
    </Brick>
  );
}

/** Notifications non lues du compte : toutes ses équipes, pas seulement l'équipe active. Chaque ligne ouvre son type. */
function TodoBlock({ notifications, onOpen }: { notifications: HomeBriefing['notifications']; onOpen: (type?: string) => void }) {
  const c = useTheme().theme.colors;
  const groups = Object.entries(STAFF_NOTIFICATIONS)
    .map(([type, label]) => ({ type, label, count: (notifications ?? []).filter((n) => n.type === type).length }))
    .filter((g) => g.count > 0);
  return (
    <Block style={[styles.todo, groups.length > 0 && { borderColor: c.warning.default }]}>
      <Pressable onPress={() => onOpen()} accessibilityRole="button" accessibilityLabel="À traiter, ouvrir toutes les notifications" hitSlop={8} style={({ pressed }) => [styles.todoHead, pressed && { opacity: 0.5 }]}>
        <Text variant="callout" weight="700" style={styles.flex}>À traiter</Text>
        <Muted>toutes équipes</Muted>
        <Ionicons name="chevron-forward" size={14} color={c.text.tertiary} />
      </Pressable>
      {groups.length === 0 ? <Muted>{notifications ? 'Rien à traiter.' : 'Notifications non chargées.'}</Muted> : groups.map((g) => (
        <Pressable key={g.type} onPress={() => onOpen(g.type)} accessibilityRole="button" accessibilityLabel={`${g.label} : ${g.count}`} style={({ pressed }) => [styles.todoRow, { borderTopColor: c.border.subtle }, pressed && { opacity: 0.5 }]}>
          <Text variant="callout" style={styles.flex}>{g.label}</Text>
          <Text variant="headline" tone="warning" numeric>{g.count}</Text>
        </Pressable>
      ))}
    </Block>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  right: { textAlign: 'right' },
  stack: { gap: 8 },
  row: { flexDirection: 'row', gap: 8 },
  share: { flex: 1, minWidth: 0, gap: 8 },
  main: { flex: 1.75, minWidth: 0, gap: 8 },
  aside: { flex: 1, minWidth: 0, gap: 8 },
  between: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 12 },

  teamRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  change: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4 },
  bandFigures: { flexDirection: 'row', justifyContent: 'space-between' },
  bandFiguresWide: { gap: 24 },

  shortcut: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12 },
  count: { minWidth: 20, borderRadius: 10, paddingHorizontal: 6, alignItems: 'center' },

  next: { paddingHorizontal: 14, paddingVertical: 12, gap: 12 },
  tight: { gap: 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  figures: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 18, rowGap: 8 },
  week: { borderTopWidth: 1, paddingTop: 10, gap: 6 },
  days: { flexDirection: 'row', gap: 3 },
  day: { flex: 1, minWidth: 0, alignItems: 'center', borderWidth: 1, borderRadius: 8, paddingVertical: 5 },
  dayEvent: { paddingTop: 3 },
  dayLabel: { fontSize: 11, lineHeight: 14 },

  chip: { minWidth: 24, alignItems: 'center', borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  formRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  score: { minWidth: 34, textAlign: 'right' },

  todo: { gap: 0, paddingBottom: 4 },
  todoHead: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingBottom: 6 },
  todoRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: StyleSheet.hairlineWidth },
});
