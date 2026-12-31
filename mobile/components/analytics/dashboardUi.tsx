/** Briques communes au tableau de bord Analyse et à ses sections de détail. */

import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '../../contexts/ThemeContext';
import { haptics } from '../../lib/design/haptics';
import { Text } from '../ui';

/** Sections qu'une brique peut ouvrir. */
export const DETAIL_KEYS = ['matches', 'insights', 'periods', 'types', 'efficiency', 'shots', 'players', 'combos', 'scenarios'] as const;
export type DetailKey = (typeof DETAIL_KEYS)[number];

export const DETAIL_TITLES: Record<DetailKey, string> = {
  matches: 'Saison match par match',
  insights: 'À retenir',
  periods: 'Quand les buts tombent',
  types: 'Comment les buts viennent',
  efficiency: 'Efficacité et gardiens',
  shots: 'Zones de tir',
  players: 'Joueurs',
  combos: 'Associations',
  scenarios: 'Scénario des matchs',
};

/** Libellés courts : ceux des briques, repris par la barre de sections. */
export const DETAIL_NAV_LABELS: Record<DetailKey, string> = {
  matches: 'Saison', insights: 'À retenir', periods: 'Quand', types: 'Comment', efficiency: 'Efficacité',
  shots: 'Zones de tir', players: 'Joueurs', combos: 'Associations', scenarios: 'Scénario',
};

/** Place disponible pour l'Analyse, barre latérale déduite : téléphone, tablette en portrait, en paysage. */
export type LayoutSize = 'phone' | 'medium' | 'wide';
export const layoutSize = (width: number): LayoutSize => (width >= 860 ? 'wide' : width >= 560 ? 'medium' : 'phone');

export const RESULT_LETTER = { W: 'V', D: 'N', L: 'D' } as const;
export const shortDate = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
export const signed = (v: number) => (v > 0 ? `+${v}` : String(v).replace('-', '−'));
export const decimal = (v: number) => v.toFixed(1).replace('.', ',');
export const percent = (v: number | null) => (v === null ? '—' : `${v} %`);

/** Nos couleurs et celles de l'adversaire, les mêmes que sur « Qui domine ». */
export function useSides() {
  const c = useTheme().theme.colors;
  return { us: c.chartSeries[0], them: c.chartSeries[3] };
}

export function useResultColors() {
  const c = useTheme().theme.colors;
  return { W: c.positive.default, D: c.warning.default, L: c.negative.default };
}

export const Muted = ({ children, style }: { children: React.ReactNode; style?: React.ComponentProps<typeof Text>['style'] }) => (
  <Text variant="caption" tone="secondary" style={style}>{children}</Text>
);

// ─── Brique ───────────────────────────────────────────────────────────────────

export function Tile({ detail, title, hint, summary, onOpen, style, children }: {
  detail: DetailKey;
  title: string;
  hint?: React.ReactNode;
  /** Contenu lu par un lecteur d'écran, la brique étant un seul bouton. */
  summary: string;
  onOpen: (key: DetailKey) => void;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const c = useTheme().theme.colors;
  return (
    <Pressable
      onPress={() => { haptics.tapLight(); onOpen(detail); }}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${summary}`}
      accessibilityHint="Ouvre le détail"
      style={({ pressed }) => [
        styles.tile,
        { backgroundColor: pressed ? c.bg.sunken : c.bg.surface, borderColor: pressed ? c.accent.border : c.border.subtle },
        style,
      ]}
    >
      <View style={styles.tileHead}>
        <Text variant="callout" weight="700" numberOfLines={1} style={styles.shrink}>{title}</Text>
        <View style={styles.hint}>{typeof hint === 'string' ? <Muted>{hint}</Muted> : hint}</View>
        <Ionicons name="chevron-forward" size={14} color={c.text.tertiary} />
      </View>
      {children}
    </Pressable>
  );
}

export function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <Muted>{label}</Muted>
    </View>
  );
}

export function SidesLegend({ short = false }: { short?: boolean }) {
  const { us, them } = useSides();
  return (
    <View style={styles.legend}>
      <LegendItem color={us} label={short ? 'Pour' : 'Marqués'} />
      <LegendItem color={them} label={short ? 'Contre' : 'Encaissés'} />
    </View>
  );
}

// ─── Détail ───────────────────────────────────────────────────────────────────

export function Panel({ title, hint, style, children }: { title: string; hint?: React.ReactNode; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const c = useTheme().theme.colors;
  return (
    <View style={[styles.panel, { backgroundColor: c.bg.surface, borderColor: c.border.subtle }, style]}>
      <View style={styles.panelHead}>
        <Text variant="headline" accessibilityRole="header">{title}</Text>
        {typeof hint === 'string' ? <Muted>{hint}</Muted> : hint}
      </View>
      {children}
    </View>
  );
}

export interface Fact { label: string; value: string; sub?: string; tone?: 'good' | 'bad'; /** 0 à 1 : jauge sous le chiffre. */ ratio?: number }

/** Chiffres clés d'une section : deux par ligne sur téléphone, tous sur une ligne sinon. */
export function Facts({ items, size }: { items: Fact[]; size: LayoutSize }) {
  const c = useTheme().theme.colors;
  const color = { good: c.positive.default, bad: c.negative.default };
  return (
    <View style={styles.facts}>
      {items.map((f) => (
        <View
          key={f.label}
          accessible
          accessibilityLabel={[f.label, f.value, f.sub].filter(Boolean).join(', ')}
          style={[styles.fact, { flexBasis: size === 'phone' ? '45%' : 130, backgroundColor: c.bg.surface, borderColor: c.border.subtle }]}
        >
          <Muted>{f.label}</Muted>
          <Text variant="title" color={f.tone && color[f.tone]} numeric>{f.value}</Text>
          {f.sub !== undefined && <Muted>{f.sub}</Muted>}
          {f.ratio !== undefined && (
            <View style={[styles.gauge, { backgroundColor: c.bg.sunken }]}>
              <View style={{ width: `${f.ratio * 100}%`, height: '100%', backgroundColor: c.accent.default }} />
            </View>
          )}
        </View>
      ))}
    </View>
  );
}

/** Choix exclusif. Défile en largeur quand les options ne tiennent pas. */
export function Segmented<K extends string | number>({ label, value, options, onChange }: {
  label: string; value: K; options: readonly { key: K; label: string }[]; onChange: (key: K) => void;
}) {
  const c = useTheme().theme.colors;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.segmentedScroll}>
      <View style={[styles.segmented, { backgroundColor: c.bg.sunken }]} accessibilityRole="tablist" accessibilityLabel={label}>
        {options.map((o) => {
          const active = o.key === value;
          return (
            <Pressable
              key={o.key}
              onPress={() => { if (!active) { haptics.select(); onChange(o.key); } }}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              hitSlop={{ top: 6, bottom: 6 }}
              style={[styles.segment, active && { backgroundColor: c.bg.surface, borderColor: c.border.strong }]}
            >
              <Text variant="callout" weight="600" tone={active ? 'accent' : 'secondary'}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

// ─── Tableau ──────────────────────────────────────────────────────────────────

export interface Cell { text: string; color?: string; bold?: boolean }

export interface Column<R> {
  head: string;
  width: number;
  cell: (row: R) => Cell | string | number;
  /** Rend la colonne triable. `null` : valeur inconnue, toujours en dernier. */
  sort?: (row: R) => number | string | null;
}

export interface LeadColumn<R> {
  head: string;
  /** Largeur figée sur téléphone ; elle s'étire ailleurs. */
  width: number;
  render: (row: R) => React.ReactNode;
  sort?: (row: R) => string;
}

function sortRows<R>(rows: R[], pick: (row: R) => number | string | null, dir: 1 | -1): R[] {
  return [...rows].sort((a, b) => {
    const [x, y] = [pick(a), pick(b)];
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return dir * (typeof x === 'string' ? x.localeCompare(String(y), 'fr') : x - Number(y));
  });
}

const HEAD_HEIGHT = 44;

/**
 * Première colonne figée, les autres défilent si la place manque : sur
 * téléphone, on garde le nom sous les yeux au lieu de comprimer les chiffres.
 */
export function DataTable<R>({ rows, lead, columns, rowKey, empty, rowHeight = 52, onPressRow, rowLabel, initialSort, limit }: {
  rows: R[];
  lead: LeadColumn<R>;
  columns: Column<R>[];
  rowKey: (row: R) => string;
  empty: string;
  rowHeight?: number;
  onPressRow?: (row: R) => void;
  rowLabel?: (row: R) => string;
  initialSort?: string;
  limit?: number;
}) {
  const c = useTheme().theme.colors;
  const [sort, setSort] = useState<{ head: string; dir: 1 | -1 } | null>(initialSort ? { head: initialSort, dir: -1 } : null);
  const [width, setWidth] = useState(0);

  const pick = sort && (sort.head === lead.head ? lead.sort : columns.find((col) => col.head === sort.head)?.sort);
  const sorted = (sort && pick ? sortRows(rows, pick, sort.dir) : rows).slice(0, limit);

  // Premier appui : le plus grand d'abord pour un chiffre, A à Z pour un nom. Second appui : l'inverse.
  const sortBy = (head: string, text: boolean) => {
    haptics.select();
    setSort((s) => (s?.head === head ? { head, dir: s.dir === 1 ? -1 : 1 } : { head, dir: text ? 1 : -1 }));
  };

  const header = (head: string, sortable: boolean, text: boolean, style: StyleProp<ViewStyle>) => {
    const active = sort?.head === head;
    return (
      <Pressable
        key={head}
        disabled={!sortable}
        onPress={() => sortBy(head, text)}
        accessibilityRole={sortable ? 'button' : undefined}
        accessibilityLabel={sortable ? `Trier par ${head}` : head}
        accessibilityValue={active ? { text: sort.dir === 1 ? 'croissant' : 'décroissant' } : undefined}
        style={[styles.headCell, style]}
      >
        <Text variant="tableHeader" tone={active ? 'accent' : 'secondary'} numberOfLines={2} style={text ? undefined : styles.right}>
          {head}{active ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}
        </Text>
      </Pressable>
    );
  };

  if (rows.length === 0) {
    return (
      <View style={[styles.panel, { backgroundColor: c.bg.surface, borderColor: c.border.subtle }]}><Muted>{empty}</Muted></View>
    );
  }

  const columnsWidth = columns.reduce((s, col) => s + col.width, 0) + 12;
  // Assez de place : la première colonne prend le reste. Sinon elle est figée et le reste défile.
  const leadWidth = Math.max(lead.width, width - columnsWidth);
  const row = { height: rowHeight, borderTopColor: c.border.subtle };

  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width - 2 * StyleSheet.hairlineWidth)}
      style={[styles.table, { backgroundColor: c.bg.surface, borderColor: c.border.subtle }]}
    >
      {width > 0 && (
        <>
          <View style={{ width: leadWidth }}>
            {header(lead.head, lead.sort !== undefined, true, { height: HEAD_HEIGHT, backgroundColor: c.bg.sunken, paddingLeft: 12 })}
            {sorted.map((r) => (
              <Pressable
                key={rowKey(r)}
                disabled={!onPressRow}
                onPress={() => onPressRow?.(r)}
                accessibilityRole={onPressRow ? 'button' : undefined}
                accessibilityLabel={onPressRow ? rowLabel?.(r) : undefined}
                style={({ pressed }) => [styles.leadCell, row, pressed && { backgroundColor: c.bg.sunken }]}
              >
                {lead.render(r)}
              </Pressable>
            ))}
          </View>
          <ScrollView horizontal bounces={false} showsHorizontalScrollIndicator={leadWidth + columnsWidth > width + 1} style={styles.flex}>
            <View style={{ paddingRight: 12, minWidth: width - leadWidth }}>
              <View style={[styles.cells, { height: HEAD_HEIGHT, backgroundColor: c.bg.sunken, marginRight: -12, paddingRight: 12 }]}>
                {columns.map((col) => header(col.head, col.sort !== undefined, false, { width: col.width }))}
              </View>
              {sorted.map((r) => (
                <Pressable
                  key={rowKey(r)} disabled={!onPressRow} onPress={() => onPressRow?.(r)}
                  style={[styles.cells, styles.rowBorder, row, { marginRight: -12, paddingRight: 12 }]}
                >
                  {columns.map((col) => {
                    const value = col.cell(r);
                    const cell: Cell = typeof value === 'object' ? value : { text: String(value) };
                    return (
                      <Text
                        key={col.head} variant="tableCell" color={cell.color} weight={cell.bold ? '700' : undefined}
                        numberOfLines={1} style={[styles.right, { width: col.width }]}
                      >
                        {cell.text}
                      </Text>
                    );
                  })}
                </Pressable>
              ))}
            </View>
          </ScrollView>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  right: { textAlign: 'right' },

  tile: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, gap: 6, minWidth: 0 },
  tileHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  hint: { flexGrow: 1, flexDirection: 'row', justifyContent: 'flex-end' },

  legend: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 8, height: 8, borderRadius: 2 },

  panel: { borderRadius: 12, borderWidth: 1, padding: 14, gap: 10 },
  panelHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, rowGap: 4 },

  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  fact: { flexGrow: 1, flexShrink: 1, borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 10, gap: 2 },
  gauge: { height: 4, borderRadius: 2, overflow: 'hidden', marginTop: 4 },

  segmentedScroll: { flexGrow: 0 },
  segmented: { flexDirection: 'row', borderRadius: 10, padding: 3, gap: 2 },
  segment: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: 'transparent' },

  table: { flexDirection: 'row', borderRadius: 12, borderWidth: 1, overflow: 'hidden' },
  headCell: { justifyContent: 'center' },
  leadCell: { justifyContent: 'center', paddingLeft: 12, paddingRight: 6, borderTopWidth: StyleSheet.hairlineWidth },
  cells: { flexDirection: 'row', alignItems: 'center' },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth },
});
