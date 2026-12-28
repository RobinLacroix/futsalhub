/**
 * PlayerScatter — nuage de points, un point par joueur, axes au choix. Miroir de
 * mobile/components/analytics/PlayerScatter.tsx.
 */
'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ScatterChart, Timer } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import { Button, Card, EmptyState, Text } from './ui';
import type { PlayerStats } from './playerStats';
import {
  AXES, LABEL_SIZE, PRESETS, axisLabel, dotRadius, fmtAxis, layoutScatter, scatterSummary, type AxisKey,
} from './scatter';
import { PlayerLink } from '../../components/PlayerLink';

const HEIGHT = 380;

function AxisSelect({ name, value, normalized, onChange }: {
  name: string; value: AxisKey; normalized: boolean; onChange: (key: AxisKey) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <label style={{ display: 'inline-flex', alignItems: 'center', gap: theme.space.sm }}>
      <Text variant="caption" tone="tertiary" weight={600}>{name}</Text>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as AxisKey)}
        style={{
          minHeight: 36, padding: `0 ${theme.space.sm}px`, borderRadius: theme.radius.sm, fontWeight: 600,
          border: `1px solid ${c.border.subtle}`, backgroundColor: c.bg.sunken, color: c.text.primary,
        }}
      >
        {AXES.map((a) => <option key={a.key} value={a.key}>{axisLabel(a.key, normalized)}</option>)}
      </select>
    </label>
  );
}

/** `rows` : joueurs de champ seulement, le filtre des gardiens est à l'appelant. */
export function PlayerScatter({ rows }: { rows: PlayerStats[] }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [x, setX] = useState<AxisKey>(PRESETS[0].x);
  const [y, setY] = useState<AxisKey>(PRESETS[0].y);
  const [normalized, setNormalized] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [width, setWidth] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);

  const layout = useMemo(
    () => (width > 0 ? layoutScatter(rows, x, y, normalized, width, HEIGHT, selectedId) : null),
    [rows, x, y, normalized, width, selectedId],
  );
  const selected = layout?.points.find((p) => p.players.some((q) => q.id === selectedId));

  return (
    <Card variant="raised" padding="md" style={{ display: 'flex', flexDirection: 'column', gap: theme.space.md }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: theme.space.sm }}>
        {PRESETS.map((p) => (
          <Button
            key={p.label}
            label={p.label}
            size="sm"
            variant={p.x === x && p.y === y ? 'primary' : 'secondary'}
            onPress={() => { setX(p.x); setY(p.y); }}
          />
        ))}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: theme.space.md }}>
        <AxisSelect name="Vertical" value={y} normalized={normalized} onChange={setY} />
        <AxisSelect name="Horizontal" value={x} normalized={normalized} onChange={setX} />
        <div style={{ flex: 1 }} />
        <Button label={normalized ? 'Par 20 min' : 'Totaux'} onPress={() => setNormalized((v) => !v)} variant={normalized ? 'primary' : 'secondary'} size="sm" icon={Timer} />
      </div>

      <div ref={ref} style={{ width: '100%' }}>
        {width > 0 && !layout && (
          <EmptyState icon={ScatterChart} title="Aucun joueur à placer" description="Aucun joueur de champ n'a de valeur sur ces deux axes." compact />
        )}
        {layout && (
          <>
            <Text variant="caption" weight={600}>↑ {axisLabel(y, normalized)}</Text>
            <svg width={width} height={HEIGHT} role="img" aria-label={scatterSummary(layout.points, x, y, normalized)} style={{ display: 'block' }}>
              <path d={`M ${layout.plot.left} ${layout.plot.top} V ${layout.plot.bottom} H ${layout.plot.right}`} fill="none" stroke={c.border.strong} strokeWidth={1} />
              <path
                d={`M ${layout.mean.cx} ${layout.plot.top} V ${layout.plot.bottom} M ${layout.plot.left} ${layout.mean.cy} H ${layout.plot.right}`}
                fill="none" stroke={c.text.tertiary} strokeWidth={1} strokeDasharray="4 4" strokeOpacity={0.7}
              />
              {layout.ticks.y.map((t) => (
                <text key={`y${t.at}`} x={layout.plot.left - 6} y={t.at + 4} textAnchor="end" fontSize={LABEL_SIZE} fill={c.text.tertiary}>{t.text}</text>
              ))}
              {layout.ticks.x.map((t) => (
                <text key={`x${t.at}`} x={t.at} y={layout.plot.bottom + 15} textAnchor="middle" fontSize={LABEL_SIZE} fill={c.text.tertiary}>{t.text}</text>
              ))}
              {layout.points.map((p) => {
                const active = p === selected;
                return (
                  <g
                    key={p.players[0].id}
                    onClick={() => setSelectedId(active ? null : p.players[0].id)}
                    style={{ cursor: 'pointer' }}
                  >
                    <circle cx={p.cx} cy={p.cy} r={14} fill="transparent" />
                    <circle cx={p.cx} cy={p.cy} r={dotRadius(p) + (active ? 2 : 0)} fill={active ? c.warning.default : c.chartSeries[4]} stroke={c.bg.surface} strokeWidth={1.5} />
                    {p.label && (
                      <text x={p.label.x} y={p.label.y} textAnchor={p.label.anchor} fontSize={LABEL_SIZE} fontWeight={active ? 700 : 500} fill={active ? c.text.primary : c.text.secondary}>
                        {p.label.text}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
            <div style={{ textAlign: 'right' }}><Text variant="caption" weight={600}>{axisLabel(x, normalized)} →</Text></div>
          </>
        )}
      </div>

      {layout && (
        <>
          {selected && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: theme.space.md, borderRadius: theme.radius.sm, backgroundColor: c.bg.sunken }}>
              {selected.players.map((p) => (
                <Text key={p.id} variant="callout">
                  <PlayerLink playerId={p.id} className="underline"><strong>{p.name}</strong></PlayerLink> · {axisLabel(y, normalized)} : {fmtAxis(p.y, y, normalized)} · {axisLabel(x, normalized)} : {fmtAxis(p.x, x, normalized)}
                </Text>
              ))}
            </div>
          )}
          <Text variant="caption" tone="tertiary">
            Pointillés : moyenne ({axisLabel(y, normalized)} {fmtAxis(layout.mean.y, y, normalized, true)}, {axisLabel(x, normalized)} {fmtAxis(layout.mean.x, x, normalized, true)}). Gardiens exclus.
            {layout.hidden > 0 && ` ${layout.hidden} joueur${layout.hidden > 1 ? 's' : ''} non placé${layout.hidden > 1 ? 's' : ''}, faute de données suffisantes.`}
          </Text>
        </>
      )}
    </Card>
  );
}
