'use client'

import { Fragment, useState } from 'react'
import {
  PROFILE_VIEWS, TIER_RINGS, buildProfile, formatStat, groupArcs, midAngle, profileSummary, radiusOf, wedgePath,
  type PerformanceData, type Profile, type ProfileRow, type ProfileView, type RowTone,
} from '@/lib/performanceProfile'

export interface ProfileColors {
  surface: string
  track: string
  border: string
  text: string
  textMuted: string
  accent: string
  tones: Record<RowTone, string>
}

const W = 420
const H = 340
const CX = W / 2
const CY = H / 2
const R = 128

const colorOf = (row: ProfileRow, c: ProfileColors) => c.tones[row.tone]

function Wedges({ profile: { rows, ranked }, view, c }: { profile: Profile; view: ProfileView; c: ProfileColors }) {
  const n = rows.length
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Profil de performance. ${profileSummary(rows, view)}`} style={{ width: '100%', display: 'block' }}>
      {rows.map((r, i) => (
        <path key={r.axis.key} d={wedgePath(CX, CY, R, i, n, 100)} fill={c.track} />
      ))}
      {rows.map((r, i) => (
        <path
          key={r.axis.key}
          d={wedgePath(CX, CY, R, i, n, r.score)}
          fill={colorOf(r, c)}
          fillOpacity={0.32}
          stroke={colorOf(r, c)}
          strokeWidth={1.75}
          strokeLinejoin="round"
        />
      ))}
      {ranked && TIER_RINGS.map(({ tier, from }) => (
        <circle key={tier} cx={CX} cy={CY} r={radiusOf(from, R)} fill="none" stroke={c.tones[tier]} strokeWidth={1.25} strokeDasharray="1.5 4" />
      ))}
      {groupArcs(CX, CY, R + 6, rows.map((r) => r.axis)).map((d) => (
        <path key={d} d={d} fill="none" stroke={c.textMuted} strokeOpacity={0.55} strokeWidth={1.5} />
      ))}
      {rows.map((r, i) => {
        const a = midAngle(i, n)
        const cos = Math.cos(a)
        const badge = formatStat(r.value, r.axis.key, view)
        const bw = badge.length * 6.5 + 10
        const bx = CX + R * 0.76 * cos
        const by = CY + R * 0.76 * Math.sin(a)
        return (
          <Fragment key={r.axis.key}>
            <rect x={bx - bw / 2} y={by - 8.5} width={bw} height={17} rx={4} fill={c.surface} stroke={colorOf(r, c)} strokeWidth={1.25} />
            <text x={bx} y={by + 4} textAnchor="middle" fontSize={11} fontWeight={700} fill={c.text}>{badge}</text>
            <text
              x={CX + (R + 15) * cos}
              y={CY + (R + 15) * Math.sin(a) + 4}
              textAnchor={cos > 0.2 ? 'start' : cos < -0.2 ? 'end' : 'middle'}
              fontSize={12}
              fontWeight={600}
              fill={c.textMuted}
            >
              {r.axis.label}
            </text>
          </Fragment>
        )
      })}
    </svg>
  )
}

function Strip({ row, c }: { row: ProfileRow; c: ProfileColors }) {
  const x = (v: number) => 6 + v * 64
  return (
    <svg viewBox="0 0 76 16" aria-hidden style={{ width: 76, height: 16, display: 'block' }}>
      <line x1={6} x2={70} y1={8} y2={8} stroke={c.border} strokeWidth={1} />
      {row.marks.map((m, i) => (
        <line key={i} x1={x(m)} x2={x(m)} y1={4} y2={12} stroke={c.textMuted} strokeOpacity={0.55} strokeWidth={1} />
      ))}
      <circle cx={x(row.playerMark)} cy={8} r={4.5} fill={colorOf(row, c)} stroke={c.surface} strokeWidth={1.25} />
    </svg>
  )
}

function Table({ profile: { rows, ranked }, view, c }: { profile: Profile; view: ProfileView; c: ProfileColors }) {
  const head = { fontSize: 11, fontWeight: 500, color: c.textMuted, padding: '0 0 4px 8px' } as const
  const num = { padding: '5px 0 5px 8px', textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' } as const
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, color: c.text }}>
      <thead>
        <tr>
          <th style={{ ...head, paddingLeft: 0, textAlign: 'left' }}>{view === 'total' ? 'Total' : 'Par 20 min'}</th>
          <th style={{ ...head, textAlign: 'right' }}>Valeur</th>
          {ranked && (
            <>
              <th style={{ ...head, textAlign: 'center' }} title="Percentile parmi les joueurs de champ">Perc.</th>
              <th style={{ ...head, textAlign: 'center' }}>Effectif</th>
              <th style={{ ...head, textAlign: 'right' }}>Méd.</th>
            </>
          )}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <Fragment key={r.axis.key}>
            {r.axis.group !== rows[i - 1]?.axis.group && (
              <tr>
                <th colSpan={ranked ? 5 : 2} scope="colgroup" style={{ textAlign: 'left', fontSize: 11, fontWeight: 600, color: c.textMuted, padding: '8px 0 2px', borderTop: `1px solid ${c.border}` }}>
                  {r.axis.group}
                </th>
              </tr>
            )}
            <tr>
              <th scope="row" style={{ textAlign: 'left', fontWeight: 500, padding: '5px 0', whiteSpace: 'nowrap' }}>
                {r.axis.label}
              </th>
              <td style={{ ...num, fontWeight: 600 }}>{formatStat(r.value, r.axis.key, view)}</td>
              {ranked && (
                <>
                  <td style={{ ...num, textAlign: 'center' }}>
                    <span style={{ display: 'inline-block', minWidth: 30, padding: '1px 5px', borderRadius: 4, fontWeight: 700, border: `1.25px solid ${colorOf(r, c)}`, background: `${colorOf(r, c)}33` }}>
                      {r.percentile}
                    </span>
                  </td>
                  <td style={{ padding: '5px 0 5px 8px' }}><div style={{ width: 76, margin: '0 auto' }}><Strip row={r} c={c} /></div></td>
                  <td style={{ ...num, color: c.textMuted }}>{formatStat(r.median ?? 0, r.axis.key, view)}</td>
                </>
              )}
            </tr>
          </Fragment>
        ))}
      </tbody>
    </table>
  )
}

/** Graphique en secteurs + tableau : situe le joueur parmi les joueurs de champ. */
export default function PlayerPerformanceProfile({ data, isGoalkeeper, colors }: {
  data: PerformanceData
  isGoalkeeper: boolean
  colors: ProfileColors
}) {
  const [view, setView] = useState<ProfileView>('total')
  const profile = buildProfile(data, isGoalkeeper, view)
  return (
    <div>
      <div role="group" aria-label="Lecture des statistiques" style={{ display: 'inline-flex', gap: 4, padding: 4, borderRadius: 10, background: colors.track, marginBottom: 12 }}>
        {PROFILE_VIEWS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            aria-pressed={view === key}
            onClick={() => setView(key)}
            style={{
              padding: '7px 14px', borderRadius: 7, fontSize: 13, fontWeight: 600, cursor: 'pointer',
              border: `1px solid ${view === key ? colors.accent : 'transparent'}`,
              background: view === key ? colors.surface : 'transparent',
              color: view === key ? colors.text : colors.textMuted,
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'center' }}>
        <div style={{ flex: '1 1 300px', maxWidth: 460, margin: '0 auto' }}><Wedges profile={profile} view={view} c={colors} /></div>
        <div style={{ flex: '1 1 320px', minWidth: 0, overflowX: 'auto' }}><Table profile={profile} view={view} c={colors} /></div>
      </div>
      <p style={{ fontSize: 12, color: colors.textMuted, margin: '12px 0 0' }}>{profile.note}</p>
    </div>
  )
}
