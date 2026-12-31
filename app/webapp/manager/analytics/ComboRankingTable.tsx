/** Classement complet des associations : lignes, trios, duos. */
'use client';

import { useState } from 'react';
import { deltaColor } from '@/lib/design/tokens';
import type { Player } from '@/types';
import { PlayerLink } from '../../components/PlayerLink';
import { useTheme } from '../../contexts/ThemeContext';
import { MIN_COMBO_SEC, type ComboStats } from './combos';
import { abbrevName, fmtTime } from './playerStats';
import { Segmented } from './DetailShell';
import { Text } from './ui';

const MIN_COMBO_MIN = MIN_COMBO_SEC / 60;

function rankTone(index: number): 'warning' | 'tertiary' {
  return index === 0 ? 'warning' : 'tertiary';
}

type ComboSortKey = 'sharedTimeSec' | 'pmGoals' | 'pmShots' | 'pmGoalsPerMin' | 'pmShotsPerMin';

export function ComboRankingTable({ allStats, playerById }: { allStats: Map<string, ComboStats>; playerById: Map<string, Player> }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [activeSize, setActiveSize] = useState<2 | 3 | 4>(3);
  const [sortKey, setSortKey] = useState<ComboSortKey>('pmGoalsPerMin');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [withPlayer, setWithPlayer] = useState('');

  const handleSort = (key: ComboSortKey) => {
    if (key === sortKey) setSortDir(d => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortKey(key); setSortDir('desc'); }
  };

  const getName = (id: string) => {
    const p = playerById.get(id);
    return p ? abbrevName(`${p.first_name} ${p.last_name}`) : id.slice(0, 6);
  };

  const combosFor = (size: 2 | 3 | 4) =>
    Array.from(allStats.values()).filter(x => x.playerIds.length === size && x.sharedTimeSec >= MIN_COMBO_SEC && (!withPlayer || x.playerIds.includes(withPlayer)));

  const players = [...new Set(Array.from(allStats.values()).filter(x => x.sharedTimeSec >= MIN_COMBO_SEC).flatMap(x => x.playerIds))]
    .map(id => ({ id, name: getName(id) }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const SIZES: { size: 2 | 3 | 4; label: string }[] = [
    { size: 4, label: 'Lignes' },
    { size: 3, label: 'Trios' },
    { size: 2, label: 'Duos' },
  ];

  if (players.length === 0) {
    return (
      <Text variant="callout" tone="tertiary" style={{ padding: theme.space.xl, textAlign: 'center' } as React.CSSProperties}>
        Pas assez de données : aucune association n&apos;a {MIN_COMBO_MIN} minutes ensemble.
      </Text>
    );
  }

  const dir = sortDir === 'asc' ? 1 : -1;
  const rows = combosFor(activeSize)
    .sort((a, b) => dir * ((a[sortKey] as number) - (b[sortKey] as number)))
    .slice(0, 10);

  const fmtPm = (v: number) => `${v > 0 ? '+' : ''}${v}`;
  const fmtPerMin = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(2)}`;

  const SortTh = ({ label, sk, flex, left }: { label: string; sk?: ComboSortKey; flex?: number; left?: boolean }) => {
    const active = sk === sortKey;
    return (
      <button
        type="button"
        disabled={!sk}
        onClick={() => sk && handleSort(sk)}
        style={{ flex: flex ?? 1, minHeight: 32, display: 'flex', alignItems: 'center', justifyContent: left ? 'flex-start' : 'center', background: 'none', border: 'none', cursor: sk ? 'pointer' : 'default', padding: 0 }}
      >
        <Text variant="tableHeader" tone={active ? 'accent' : 'tertiary'} style={left ? undefined : ({ textAlign: 'center' } as React.CSSProperties)}>
          {label}{active ? (sortDir === 'asc' ? ' ▲' : ' ▼') : ''}
        </Text>
      </button>
    );
  };

  return (
    <>
      <div style={{ borderRadius: theme.radius.md, border: `1px solid ${c.border.subtle}`, overflow: 'hidden', marginBottom: theme.space.sm, backgroundColor: c.bg.surface }}>
        <div className="flex flex-wrap items-center gap-3 p-3" style={{ borderBottom: `1px solid ${c.border.subtle}` }}>
          <Segmented
            label="Taille de l'association" value={activeSize} onChange={setActiveSize}
            options={SIZES.map(x => ({ key: x.size, label: `${x.label} (${combosFor(x.size).length})` }))}
          />
          <label className="flex items-center gap-2 text-sm" style={{ color: c.text.secondary }}>
            Avec
            <select
              value={withPlayer} onChange={(e) => setWithPlayer(e.target.value)}
              className="h-9 rounded-lg px-2 text-sm" style={{ background: c.bg.surface, color: c.text.primary, border: `1px solid ${c.border.strong}` }}
            >
              <option value="">tous les joueurs</option>
              {players.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        </div>

        {rows.length === 0 ? (
          <Text variant="callout" tone="tertiary" style={{ padding: theme.space.xl, textAlign: 'center' } as React.CSSProperties}>
            Aucune association de cette taille n&apos;a {MIN_COMBO_MIN} minutes ensemble.
          </Text>
        ) : (
          <>
            <div style={{ display: 'flex', padding: `${theme.space.sm}px ${theme.space.md}px`, borderBottom: `1px solid ${c.border.subtle}`, alignItems: 'center', backgroundColor: c.bg.sunken }}>
              <div style={{ width: 20, marginRight: 4 }} />
              <div className="flex-[2] lg:flex-[3]"><SortTh label="Joueurs" left /></div>
              <SortTh label="Tps" sk="sharedTimeSec" />
              <SortTh label="+/-B" sk="pmGoals" />
              <SortTh label="+/-T" sk="pmShots" />
              <SortTh label="B/min" sk="pmGoalsPerMin" />
              <SortTh label="T/min" sk="pmShotsPerMin" />
            </div>

            {rows.map((combo, i) => (
              <div key={combo.playerIds.join('|')} style={{ display: 'flex', padding: '9px 12px', alignItems: 'flex-start', borderBottom: `1px solid ${c.border.subtle}`, backgroundColor: i % 2 === 1 ? c.bg.stripe : 'transparent' }}>
                <Text variant="caption" weight={700} tone={rankTone(i)} numeric style={{ width: 16, textAlign: 'center', paddingTop: 2, marginRight: theme.space.xs } as React.CSSProperties}>{i + 1}</Text>
                <div className="flex min-w-0 flex-[2] flex-col gap-x-3 pr-1 lg:flex-[3] lg:flex-row lg:flex-wrap">
                  {combo.playerIds.map(pid => <Text key={pid} variant="callout" numberOfLines={1}><PlayerLink playerId={playerById.has(pid) ? pid : null}>{getName(pid)}</PlayerLink></Text>)}
                </div>
                <Text variant="tableCell" tone={sortKey === 'sharedTimeSec' ? 'accent' : 'secondary'} style={{ flex: 1, textAlign: 'center', paddingTop: 2 } as React.CSSProperties}>{fmtTime(combo.sharedTimeSec)}</Text>
                <Text variant="tableCell" color={deltaColor(theme, combo.pmGoals)} style={{ flex: 1, textAlign: 'center', paddingTop: 2 } as React.CSSProperties}>{fmtPm(combo.pmGoals)}</Text>
                <Text variant="tableCell" color={deltaColor(theme, combo.pmShots)} style={{ flex: 1, textAlign: 'center', paddingTop: 2 } as React.CSSProperties}>{fmtPm(combo.pmShots)}</Text>
                <Text variant="tableCell" color={deltaColor(theme, combo.pmGoalsPerMin)} style={{ flex: 1, textAlign: 'center', paddingTop: 2 } as React.CSSProperties}>{fmtPerMin(combo.pmGoalsPerMin)}</Text>
                <Text variant="tableCell" color={deltaColor(theme, combo.pmShotsPerMin)} style={{ flex: 1, textAlign: 'center', paddingTop: 2 } as React.CSSProperties}>{fmtPerMin(combo.pmShotsPerMin)}</Text>
              </div>
            ))}

            <Text variant="caption" tone="tertiary" style={{ padding: theme.space.sm, paddingLeft: theme.space.md, paddingRight: theme.space.md, borderTop: `1px solid ${c.border.subtle}` } as React.CSSProperties}>
              B/min = buts par minute · T/min = tirs par minute · min. {MIN_COMBO_MIN} min ensemble · gardien exclu
            </Text>
          </>
        )}
      </div>
    </>
  );
}
