/**
 * PlayerCharts — courbe de note, courbe de questionnaire (P0-7)
 *
 * Le radar a été remplacé par `PlayerPerformanceProfile.tsx`.
 *
 * Extraits de `PlayerDetailView.tsx` (1 330 lignes) avant restylage, selon la
 * règle du repo : décomposer d'abord. Les graphiques sont de la pure
 * présentation, ils n'avaient aucune raison de vivre dans l'écran.
 *
 * Corrections apportées au passage :
 *
 * - **Toutes les teintes viennent du thème.** Les grilles étaient tracées en
 *   `rgba(26,39,68,0.06)`, une valeur calculée pour un fond clair : sur canvas
 *   anthracite, les lignes de grille disparaissaient purement et simplement.
 * - La courbe de note utilisait cinq teintes en dur (`#059669`, `#16a34a`,
 *   `#6b7280`, `#f97316`, `#dc2626`) : une échelle rouge-vert continue, donc
 *   illisible en deutéranopie. Elle passe sur la rampe sémantique à trois pôles.
 */

import React, { useMemo, useState } from 'react';
import { View, StyleSheet, Pressable } from 'react-native';
import Svg, { Line, Circle, Text as SvgText, Path } from 'react-native-svg';
import { useTheme } from '../../contexts/ThemeContext';
import { Text } from '../ui';
import { fmPalette, type FMPalette } from './fmPalette';
// Tracé et étiquetage partagés avec `components/charts/LineChart` : ces deux
// aides étaient dupliquées, une troisième copie serait née avec le graphique suivant.
import { smoothPath, labelledIndexes } from '../charts/LineChart';
import type { PlayerFeedbackRow } from '../../lib/services/feedback';

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

// ─── Courbe de questionnaire ──────────────────────────────────────────────────

type FeedbackKey = 'auto_evaluation' | 'rpe' | 'physical_form' | 'pleasure' | 'coach_note';

const FEEDBACK_LINES: { key: FeedbackKey; label: string; seriesIndex: number }[] = [
  { key: 'auto_evaluation', label: 'Auto-évaluation', seriesIndex: 0 },
  { key: 'rpe', label: 'Intensité', seriesIndex: 3 },
  { key: 'physical_form', label: 'Forme', seriesIndex: 1 },
  { key: 'pleasure', label: 'Plaisir', seriesIndex: 2 },
];

// Volet C : note staff superposée à la même courbe, jamais une couleur de
// palette (qui varie selon le thème) — ambre fixe pour ne jamais la confondre
// avec les 4 courbes d'auto-évaluation.
const STAFF_NOTE_LINE = { key: 'coach_note' as const, label: 'Note staff 🔒', seriesIndex: -1 };
const STAFF_NOTE_COLOR = '#D97706';

type FeedbackRowWithNote = PlayerFeedbackRow & { coach_note: number | null };

export function FeedbackLineChart({
  rows,
  coachNoteByMatch,
}: {
  rows: PlayerFeedbackRow[];
  /**
   * Note staff (Volet C) à superposer sur la courbe Auto-évaluation, clé =
   * match_id. STAFF-ONLY : ne jamais passer cette prop depuis l'écran joueur
   * (`isManager` false) — sa seule absence garantit l'invisibilité joueur ici,
   * la RLS de la table fait le reste côté données.
   */
  coachNoteByMatch?: Record<string, number>;
}) {
  const { theme } = useTheme();
  const p = useMemo(() => fmPalette(theme.colors, theme.scheme), [theme]);
  const showStaffNote = !!coachNoteByMatch;
  const lines = showStaffNote ? [...FEEDBACK_LINES, STAFF_NOTE_LINE] : FEEDBACK_LINES;
  const colorFor = (key: FeedbackKey, seriesIndex: number) =>
    key === 'coach_note' ? STAFF_NOTE_COLOR : p.series[seriesIndex] ?? p.accent;
  const [active, setActive] = useState<Set<FeedbackKey>>(() => new Set(lines.map((l) => l.key)));
  const [width, setWidth] = useState(0);

  const data: FeedbackRowWithNote[] = rows.slice(-20).map((row) => ({
    ...row,
    coach_note: showStaffNote && row.match_id ? coachNoteByMatch[row.match_id] ?? null : null,
  }));
  const n = data.length;
  const PAD_L = 28;
  const PAD_R = 8;
  const PAD_T = 10;
  const PAD_B = 34;
  const plotW = Math.max(0, width - PAD_L - PAD_R);
  const plotH = 130;
  const svgH = PAD_T + plotH + PAD_B;
  const toY = (v: number) => PAD_T + plotH - ((v - 1) / 9) * plotH;
  const toX = (i: number) => PAD_L + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);

  const toggle = (k: FeedbackKey) =>
    setActive((prev) => {
      if (prev.has(k) && prev.size === 1) return prev; // au moins une courbe visible
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });

  const last = data[data.length - 1];
  const activeLines = lines.filter((l) => active.has(l.key));

  return (
    <View>
      <View style={styles.filterRow}>
        {lines.map(({ key, label, seriesIndex }) => {
          const on = active.has(key);
          const color = colorFor(key, seriesIndex);
          return (
            <Pressable
              key={key}
              onPress={() => toggle(key)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={label}
              style={[
                styles.filterChip,
                {
                  borderColor: on ? color : p.border,
                  backgroundColor: on ? p.surface2 : 'transparent',
                },
              ]}
            >
              <View style={[styles.filterDot, { backgroundColor: on ? color : p.border }]} />
              <Text variant="caption" color={on ? color : p.text3} weight="700">
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={styles.full}>
        {width > 0 && (
          <Svg width={width} height={svgH}>
            {[2, 4, 6, 8, 10].map((v) => (
              <React.Fragment key={v}>
                <Line x1={PAD_L} y1={toY(v)} x2={PAD_L + plotW} y2={toY(v)} stroke={p.grid} strokeWidth={1} />
                <SvgText x={PAD_L - 5} y={toY(v) + 4} textAnchor="end" fontSize={11} fill={p.text3}>
                  {v}
                </SvgText>
              </React.Fragment>
            ))}
            <Line
              x1={PAD_L}
              y1={PAD_T + plotH}
              x2={PAD_L + plotW}
              y2={PAD_T + plotH}
              stroke={p.border}
              strokeWidth={1}
            />
            {activeLines.map(({ key, seriesIndex }) => {
              const color = colorFor(key, seriesIndex);
              const pts = data.reduce<{ x: number; y: number }[]>((acc, row, i) => {
                const v = row[key];
                if (v != null) acc.push({ x: toX(i), y: toY(v as number) });
                return acc;
              }, []);
              const d = smoothPath(pts);
              return d ? (
                <Path
                  key={key}
                  d={d}
                  fill="none"
                  stroke={color}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeDasharray={key === 'coach_note' ? '5,4' : undefined}
                />
              ) : null;
            })}
            {activeLines.map(({ key, seriesIndex }) =>
              data.map((row, i) => {
                const v = row[key];
                return v == null ? null : (
                  <Circle
                    key={`${key}-${i}`}
                    cx={toX(i)}
                    cy={toY(v as number)}
                    r={3}
                    fill={colorFor(key, seriesIndex)}
                  />
                );
              })
            )}
            {labelledIndexes(n).map((i) => (
              <SvgText
                key={i}
                x={toX(i)}
                y={PAD_T + plotH + 16}
                textAnchor="middle"
                fontSize={11}
                fill={p.text3}
              >
                {shortDate(data[i].date)}
              </SvgText>
            ))}
          </Svg>
        )}
      </View>

      {last && activeLines.some((l) => last[l.key] != null) && (
        <View style={[styles.lastRow, { borderTopColor: p.divider }]}>
          <Text variant="caption" tone="tertiary" weight="700">
            Dernière séance
          </Text>
          <View style={styles.lastVals}>
            {activeLines.map(({ key, label, seriesIndex }) =>
              last[key] == null ? null : (
                <View
                  key={key}
                  style={[styles.lastItem, { backgroundColor: p.surface2, borderColor: p.border }]}
                  accessible
                  accessibilityLabel={`${label} : ${last[key]} sur 10`}
                >
                  <Text variant="title" color={colorFor(key, seriesIndex)} numeric>
                    {String(last[key])}
                  </Text>
                  <Text variant="caption" tone="tertiary" numberOfLines={1}>
                    {label}
                  </Text>
                </View>
              )
            )}
          </View>
        </View>
      )}
    </View>
  );
}

// ─── Courbe de note de match ──────────────────────────────────────────────────

/**
 * Trois pôles au lieu d'une échelle rouge-vert continue à cinq crans. Une
 * échelle continue rouge → orange → gris → vert clair → vert foncé est
 * indistinguable en deutéranopie : elle ne portait donc aucune information pour
 * environ 8 % du public visé.
 */
export function ratingColor(rating: number, p: FMPalette): string {
  if (rating >= 6) return p.positive;
  if (rating >= 4.5) return p.neutral;
  return p.negative;
}

export function RatingLineChart({ series }: { series: { date: string; rating: number }[] }) {
  const { theme } = useTheme();
  const p = useMemo(() => fmPalette(theme.colors, theme.scheme), [theme]);
  const [width, setWidth] = useState(0);

  const data = series.slice(-20);
  const n = data.length;
  const avg = n > 0 ? data.reduce((s, r) => s + r.rating, 0) / n : 0;

  const PAD_L = 24;
  const PAD_R = 8;
  const PAD_T = 10;
  const PAD_B = 34;
  const plotW = Math.max(0, width - PAD_L - PAD_R);
  const plotH = 130;
  const svgH = PAD_T + plotH + PAD_B;
  const toY = (v: number) => PAD_T + plotH - (v / 10) * plotH;
  const toX = (i: number) => PAD_L + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);

  return (
    <View>
      <View style={styles.summaryRow}>
        <Text variant="callout" tone="tertiary" weight="700">
          Moyenne
        </Text>
        <View style={[styles.summaryBadge, { backgroundColor: ratingColor(avg, p) }]}>
          <Text variant="headline" color={p.onFill} numeric>
            {avg.toFixed(1)}
          </Text>
        </View>
        <Text variant="callout" tone="tertiary">
          sur {n} match{n > 1 ? 's' : ''}
        </Text>
      </View>

      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={styles.full}>
        {width > 0 && (
          <Svg width={width} height={svgH}>
            {[0, 2, 4, 6, 8, 10].map((v) => (
              <React.Fragment key={v}>
                <Line x1={PAD_L} y1={toY(v)} x2={PAD_L + plotW} y2={toY(v)} stroke={p.grid} strokeWidth={1} />
                <SvgText x={PAD_L - 5} y={toY(v) + 4} textAnchor="end" fontSize={11} fill={p.text3}>
                  {v}
                </SvgText>
              </React.Fragment>
            ))}
            {(() => {
              const d = smoothPath(data.map((r, i) => ({ x: toX(i), y: toY(r.rating) })));
              return d ? <Path d={d} fill="none" stroke={p.accent} strokeWidth={2} strokeLinecap="round" /> : null;
            })()}
            {data.map((r, i) => (
              <Circle key={i} cx={toX(i)} cy={toY(r.rating)} r={3.5} fill={ratingColor(r.rating, p)} />
            ))}
            {labelledIndexes(n).map((i) => (
              <SvgText
                key={i}
                x={toX(i)}
                y={PAD_T + plotH + 16}
                textAnchor="middle"
                fontSize={11}
                fill={p.text3}
              >
                {shortDate(data[i].date)}
              </SvgText>
            ))}
          </Svg>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  full: { width: '100%' },

  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 11,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  filterDot: { width: 8, height: 8, borderRadius: 4 },

  lastRow: { marginTop: 14, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, gap: 8 },
  lastVals: { flexDirection: 'row', gap: 8 },
  lastItem: {
    flex: 1,
    alignItems: 'center',
    borderRadius: 8,
    paddingVertical: 10,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 1,
  },

  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  summaryBadge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 8 },
});
