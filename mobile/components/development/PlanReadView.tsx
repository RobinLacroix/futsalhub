/** Lecture d'un plan. Partagé entre l'espace joueur et la fiche côté staff. */
import { View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '../../contexts/ThemeContext';
import { Badge, Card, Text } from '../ui';
import {
  MOMENT_LABELS,
  OUTCOMES,
  findReview,
  levelLabel,
  type MyPlan,
  type PlanObjective,
  type ReviewMoment,
  type StaffPlan,
} from '../../lib/services/developmentPlans';

const MOMENTS: ReviewMoment[] = ['midpoint', 'final'];

function Lines({ label, items }: { label: string; items: string[] }) {
  const { theme } = useTheme();
  if (items.length === 0) return null;
  return (
    <View style={{ gap: theme.space.xs }}>
      <Text variant="callout" tone="secondary" weight="600">{label}</Text>
      {items.map((it, i) => (
        <View key={`${i}-${it}`} style={{ flexDirection: 'row', gap: theme.space.sm }}>
          <Ionicons name="ellipse" size={6} color={theme.colors.accent.default} style={{ marginTop: 8 }} />
          <Text variant="body" style={{ flex: 1 }}>{it}</Text>
        </View>
      ))}
    </View>
  );
}

/** Les deux avis côte à côte. L'écart est écrit, pas seulement coloré. */
export function ReviewSummary({ objective, viewer }: { objective: PlanObjective; viewer: 'player' | 'staff' }) {
  const { theme } = useTheme();
  const rows = MOMENTS.map((m) => ({
    moment: m,
    player: findReview(objective, m, 'player'),
    staff: findReview(objective, m, 'staff'),
  })).filter((r) => r.player || r.staff);
  if (rows.length === 0) return null;

  return (
    <View style={{ gap: theme.space.sm }}>
      {rows.map(({ moment, player, staff }) => {
        const gap = player?.level && staff?.level ? Math.abs(player.level - staff.level) : 0;
        return (
          <View key={moment} style={{ gap: theme.space.xs }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.sm, alignItems: 'center' }}>
              <Text variant="callout" tone="secondary" weight="600">{MOMENT_LABELS[moment]}</Text>
              {gap > 0 && <Badge label="Écart à discuter" tone="warning" size="sm" icon="chatbubbles-outline" />}
            </View>
            {player && (
              <Text variant="body">
                {viewer === 'player' ? 'Mon avis' : 'Joueur'} : {player.hidden ? 'reçu, donne le tien pour le voir' : levelLabel(player.level)}
                {player.comment ? `. ${player.comment}` : ''}
              </Text>
            )}
            {staff && (
              <Text variant="body">
                Staff : {levelLabel(staff.level)}
                {staff.comment ? `. ${staff.comment}` : ''}
              </Text>
            )}
          </View>
        );
      })}
    </View>
  );
}

export function PlanReadView({ plan, viewer }: { plan: MyPlan | StaffPlan; viewer: 'player' | 'staff' }) {
  const { theme } = useTheme();
  const mine = viewer === 'player';
  return (
    <View style={{ gap: theme.space.md }}>
      <Card variant="raised" padding="lg" style={{ gap: theme.space.md }}>
        <Text variant="callout" tone="secondary" weight="600">{mine ? 'Mon rôle' : 'Rôle'}</Text>
        <Text variant="title" accessibilityRole="header">{plan.role_title || 'À définir'}</Text>
        <Lines label="Avec ballon" items={plan.with_ball} />
        <Lines label="Sans ballon" items={plan.without_ball} />
        <Lines label={mine ? 'Mes points forts' : 'Points forts'} items={plan.strengths} />
      </Card>

      {plan.objectives.map((o) => (
        <Card key={o.id} variant="raised" padding="lg" style={{ gap: theme.space.md }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.sm }}>
            <Badge label={`Axe ${o.position}`} tone="accent" size="sm" />
            {o.principle && <Badge label={o.principle} tone="neutral" size="sm" />}
            {o.outcome && (
              <Badge label={OUTCOMES.find((x) => x.value === o.outcome)?.label ?? ''} tone="positive" size="sm" icon="flag-outline" />
            )}
          </View>
          <Text variant="headline" accessibilityRole="header">{o.title}</Text>
          <Text variant="body">{o.criterion}</Text>
          {!!o.player_action && <Lines label={mine ? 'Moi' : 'Le joueur'} items={[o.player_action]} />}
          {!!o.staff_commitment && <Lines label="Le staff" items={[o.staff_commitment]} />}
          <ReviewSummary objective={o} viewer={viewer} />
        </Card>
      ))}
    </View>
  );
}
