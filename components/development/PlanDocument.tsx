'use client';

/** Lecture d'un plan sur le web, dans l'espace joueur et sur la fiche imprimable du staff. */
import { useTheme } from '@/app/webapp/contexts/ThemeContext';
import {
  MOMENT_LABELS,
  OUTCOMES,
  findReview,
  levelLabel,
  type MyPlan,
  type ReviewMoment,
  type StaffPlan,
} from '@/lib/services/developmentPlansService';

const MOMENTS: ReviewMoment[] = ['midpoint', 'final'];

function List({ label, items }: { label: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div className="mt-3">
      <h4 className="text-sm font-semibold">{label}</h4>
      <ul className="mt-1 list-disc pl-5 text-base">{items.map((x, i) => <li key={`${i}-${x}`}>{x}</li>)}</ul>
    </div>
  );
}

export function PlanDocument({ plan, viewer }: { plan: MyPlan | StaffPlan; viewer: 'player' | 'staff' }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const mine = viewer === 'player';
  const box = { background: c.bg.surface, border: `1px solid ${c.border.subtle}`, color: c.text.primary, breakInside: 'avoid' as const };

  return (
    <div className="flex flex-col gap-3">
      <section className="rounded-xl p-4" style={box}>
        <h3 className="text-lg font-bold">{plan.role_title || 'Rôle à définir'}</h3>
        <List label="Avec ballon" items={plan.with_ball} />
        <List label="Sans ballon" items={plan.without_ball} />
        <List label={mine ? 'Mes points forts' : 'Points forts'} items={plan.strengths} />
      </section>
      {plan.objectives.map((o) => (
        <section key={o.id} className="rounded-xl p-4" style={box}>
          <p className="text-sm" style={{ color: c.text.secondary }}>
            {[`Axe ${o.position}`, o.principle, OUTCOMES.find((x) => x.value === o.outcome)?.label].filter(Boolean).join(' · ')}
          </p>
          <h3 className="mt-1 text-lg font-bold">{o.title}</h3>
          <p className="mt-1 text-base">{o.criterion}</p>
          <List label={mine ? 'Moi' : 'Le joueur'} items={o.player_action ? [o.player_action] : []} />
          <List label="Le staff" items={o.staff_commitment ? [o.staff_commitment] : []} />
          {MOMENTS.map((m) => {
            const player = findReview(o, m, 'player');
            const staff = findReview(o, m, 'staff');
            if (!player && !staff) return null;
            return (
              <div key={m} className="mt-3 text-base">
                <h4 className="text-sm font-semibold">
                  {MOMENT_LABELS[m]}
                  {player?.level && staff?.level && player.level !== staff.level ? ', écart à discuter' : ''}
                </h4>
                {player && <p>{mine ? 'Mon avis' : 'Joueur'} : {player.hidden ? 'reçu' : levelLabel(player.level)}{player.comment ? `. ${player.comment}` : ''}</p>}
                {staff && <p>Staff : {levelLabel(staff.level)}{staff.comment ? `. ${staff.comment}` : ''}</p>}
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}
