'use client';

/** Détail « Disponibilité » : infirmerie puis effectif complet, avec changement de statut. */

import { Pencil, TrendingUp, Users } from 'lucide-react';
import { zoneLabel } from '@/lib/painMap';
import { AVAILABILITY_META, returnLabel, sinceLabel, SIDE_LABELS, type ResolvedPlayer } from '@/lib/availability';
import { T, TONE_COLORS, TONE_TEXT } from '../theme';
import { PlayerLink } from '../../../components/PlayerLink';

interface AvailabilityDetailProps {
  resolved: ResolvedPlayer[];
  outList: ResolvedPlayer[];
  /** Joueurs avec un état enregistré. */
  recorded: number;
  /** Épisodes sur la même zone en 12 mois, par joueur. */
  recurrence: Record<string, number>;
  onEdit: (entry: ResolvedPlayer) => void;
  onShowLoad: (playerId: string) => void;
}

export default function AvailabilityDetail({ resolved, outList, recorded, recurrence, onEdit, onShowLoad }: AvailabilityDetailProps) {
  return (
    <>
      {/* Le rappel qui évite le contresens le plus probable de l'écran. */}
      <p className="mb-6 text-xs" style={{ color: T.textMuted }}>
        Un joueur sans statut saisi est compté comme disponible : {resolved.length} joueurs
        dans l&apos;effectif, {recorded} avec un état enregistré.
      </p>
      {/* ── Infirmerie ──────────────────────────────────────────────── */}
      <section
        className="mb-4 rounded-lg border"
        style={{ backgroundColor: T.cardBg, borderColor: T.border }}
      >
        <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: T.border }}>
          <h2 className="text-base font-semibold" style={{ color: T.text }}>
            Infirmerie
          </h2>
          <span className="text-sm" style={{ color: T.textMuted }}>
            {outList.length} joueur{outList.length > 1 ? 's' : ''}
          </span>
        </div>
        {outList.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm" style={{ color: T.textMuted }}>
            Aucun joueur indisponible. Utilisez la liste ci-dessous pour déclarer un statut.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--fh-border-subtle)]" style={{ borderColor: T.border }}>
            {outList.map((entry) => {
              const row = entry.row!;
              const meta = AVAILABILITY_META[entry.status];
              const tone = TONE_COLORS[meta.tone];
              return (
                <li key={entry.player.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <span
                    className="shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium"
                    style={{ color: TONE_TEXT[meta.tone], backgroundColor: tone.bg, borderColor: tone.border }}
                  >
                    {meta.label}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium" style={{ color: T.text }}>
                      {entry.player.number != null ? `${entry.player.number}. ` : ''}
                      <PlayerLink playerId={entry.player.id}>
                        {entry.player.first_name} {entry.player.last_name}
                      </PlayerLink>
                    </p>
                    <p className="truncate text-sm" style={{ color: T.textMuted }}>
                      {sinceLabel(row.days_out)}
                      {row.zone ? ` · ${zoneLabel(row.zone)}` : ''}
                      {row.side && row.side !== 'C' ? ` (${SIDE_LABELS[row.side]})` : ''}
                      {' · '}
                      {returnLabel(row)}
                    </p>
                    {row.zone && recurrence[entry.player.id] >= 2 && (
                      <p className="truncate text-xs font-medium" style={{ color: T.fair }}>
                        {recurrence[entry.player.id]}ᵉ épisode {zoneLabel(row.zone).toLowerCase()}
                        {row.side && row.side !== 'C' ? ` ${SIDE_LABELS[row.side]}` : ''} en 12 mois
                      </p>
                    )}
                    {row.note && (
                      <p className="truncate text-xs italic" style={{ color: T.textMuted }}>
                        {row.note}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onShowLoad(entry.player.id)}
                    className="flex shrink-0 items-center gap-1 rounded-md border px-3 py-1.5 text-sm"
                    style={{ borderColor: T.border, color: T.text }}
                  >
                    <TrendingUp className="h-3.5 w-3.5" />
                    Sa charge
                  </button>
                  <button
                    type="button"
                    onClick={() => onEdit(entry)}
                    className="flex shrink-0 items-center gap-1 rounded-md border px-3 py-1.5 text-sm"
                    style={{ borderColor: T.border, color: T.text }}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Modifier
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {/* ── Effectif complet ─────────────────────────────────────────── */}
      <section className="rounded-lg border" style={{ backgroundColor: T.cardBg, borderColor: T.border }}>
        <div className="flex items-center gap-2 border-b px-4 py-3" style={{ borderColor: T.border }}>
          <Users className="h-4 w-4" style={{ color: T.textMuted }} />
          <h2 className="text-base font-semibold" style={{ color: T.text }}>
            Effectif
          </h2>
        </div>
        {resolved.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm" style={{ color: T.textMuted }}>
            Aucun joueur dans l&apos;équipe active.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--fh-border-subtle)]" style={{ borderColor: T.border }}>
            {resolved.map((entry) => {
              const meta = AVAILABILITY_META[entry.status];
              return (
                <li key={entry.player.id} className="flex items-center gap-3 px-4 py-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: TONE_TEXT[meta.tone] }}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate text-sm" style={{ color: T.text }}>
                    {entry.player.number != null ? `${entry.player.number}. ` : ''}
                    <PlayerLink playerId={entry.player.id}>
                      {entry.player.first_name} {entry.player.last_name}
                    </PlayerLink>
                  </span>
                  <span className="shrink-0 text-sm" style={{ color: TONE_TEXT[meta.tone] }}>
                    {meta.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => onEdit(entry)}
                    aria-label={`Modifier le statut de ${entry.player.first_name} ${entry.player.last_name}`}
                    className="shrink-0 rounded p-1.5 hover:bg-gray-100"
                    style={{ color: T.textMuted }}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
