/**
 * Accueil staff. Sans équipe : premiers pas. Sinon, le tableau de bord du jour
 * (`components/home/HomeDashboard.tsx`) et le changement d'équipe.
 */

import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '../../contexts/ThemeContext';
import { useActiveTeam } from '../../contexts/ActiveTeamContext';
import { useActiveSeason } from '../../contexts/ActiveSeasonContext';
import { useNotifications } from '../../contexts/NotificationContext';
import { useHomeBriefing } from '../../hooks/useHomeBriefing';
import { getUserClubId } from '../../lib/services/clubs';
import { haptics } from '../../lib/design/haptics';
import { useLayoutSize } from '../../components/dashboard/bricks';
import { HomeBand, HomeDashboard } from '../../components/home/HomeDashboard';
import { Screen, Section, Card, Button, Text, Sheet, EmptyState, SkeletonStats } from '../../components/ui';

export default function HomeScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const c = theme.colors;
  const { activeTeam, activeTeamId, teams, loading: teamsLoading, setActiveTeamId, refetchTeams, canEditActiveTeam } =
    useActiveTeam();
  const { activeSeason } = useActiveSeason();
  const { counts, refresh: refreshCounts } = useNotifications();
  const briefing = useHomeBriefing(activeTeam, activeSeason);
  const { loading, error, refresh } = briefing;
  const { size, onLayout } = useLayoutSize();
  const [refreshing, setRefreshing] = useState(false);

  const [teamSheet, setTeamSheet] = useState(false);
  const [hasNoClub, setHasNoClub] = useState<boolean | null>(null);

  useEffect(() => { void refetchTeams(); }, [refetchTeams]);

  const checkUserClub = useCallback(async () => {
    if (!teamsLoading && teams.length === 0) {
      try { setHasNoClub((await getUserClubId()) === null); }
      catch { setHasNoClub(false); }
    } else { setHasNoClub(false); }
  }, [teamsLoading, teams.length]);

  useEffect(() => { void checkUserClub(); }, [checkUserClub]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([refresh(), refreshCounts()]);
    setRefreshing(false);
  }, [refresh, refreshCounts]);

  // ── Aucune équipe : l'accueil redevient un écran d'onboarding ──────────────

  if (!teamsLoading && teams.length === 0) {
    return (
      <Screen>
        <BrandHeader />
        {hasNoClub ? (
          <Section title="Premiers pas" subtitle="Choisis comment tu rejoins FutsalHub">
            <View style={{ gap: theme.space.md }}>
              <OnboardingRow
                icon="add-circle-outline"
                title="Créer un club"
                description="Tu deviens administrateur et tu invites ton staff."
                onPress={() => router.push('/(tabs)/create-club')}
              />
              <OnboardingRow
                icon="enter-outline"
                title="Rejoindre un club en tant que staff"
                description="Avec le code d'invitation fourni par l'administrateur."
                onPress={() => router.push('/(tabs)/join-club-staff' as any)}
              />
              <OnboardingRow
                icon="person-add-outline"
                title="Lier un profil joueur"
                description="Avec le code fourni par ton coach."
                onPress={() => router.push('/join-club' as any)}
              />
            </View>
          </Section>
        ) : (
          <Section>
            <EmptyState
              icon="flag-outline"
              title="Aucune équipe"
              description="Crée ta première équipe pour commencer à suivre tes séances et tes matchs."
              action={{ label: 'Ajouter une équipe', onPress: () => router.push('/(tabs)/teams') }}
            />
          </Section>
        )}
      </Screen>
    );
  }

  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing} fullWidth bleed>
      <View onLayout={onLayout} style={{ gap: 8, paddingTop: theme.space.sm, paddingHorizontal: size === 'phone' ? 12 : theme.space.lg }}>
        {size && (
          <>
            <HomeBand
              name={activeTeam?.name ?? '—'} events={briefing.events} played={briefing.played} size={size}
              onChangeTeam={teams.length > 1 ? () => setTeamSheet(true) : undefined}
            />
            {loading ? (
              <Card variant="flat" padding="none"><SkeletonStats count={4} columns={2} /></Card>
            ) : error ? (
              <EmptyState
                icon="cloud-offline-outline"
                title="Données indisponibles"
                description={error}
                action={{ label: 'Réessayer', onPress: () => void onRefresh() }}
                tone="negative"
                compact
              />
            ) : (
              <HomeDashboard briefing={briefing} size={size} canEdit={canEditActiveTeam} feedCount={counts.post_tag} />
            )}
          </>
        )}
      </View>

      {/* Sélecteur d'équipe */}
      <Sheet
        visible={teamSheet}
        onClose={() => setTeamSheet(false)}
        title="Choisir une équipe"
        subtitle="L'équipe active s'applique à tout le contenu de l'app"
      >
        {teams.map((team) => {
          const isActive = team.id === activeTeamId;
          return (
            <Card
              key={team.id}
              variant={isActive ? 'accent' : 'flat'}
              padding="md"
              onPress={async () => {
                await setActiveTeamId(team.id);
                setTeamSheet(false);
              }}
              accessibilityLabel={`Activer l'équipe ${team.name}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.md }}
            >
              <View
                style={{
                  width: 10, height: 10, borderRadius: 5,
                  backgroundColor: team.color || c.neutralData,
                }}
              />
              <View style={{ flex: 1 }}>
                <Text variant="body" tone={isActive ? 'accent' : 'primary'}>{team.name}</Text>
                {team.category ? (
                  <Text variant="caption" tone="tertiary">{team.category} · {team.level}</Text>
                ) : null}
              </View>
              {isActive ? (
                <Ionicons name="checkmark-circle" size={20} color={c.accent.default} />
              ) : null}
            </Card>
          );
        })}
        <Button
          label="Gérer les équipes"
          onPress={() => { setTeamSheet(false); router.push('/(tabs)/teams' as any); }}
          variant="ghost"
          block
          icon="settings-outline"
        />
      </Sheet>
    </Screen>
  );
}

// ─── Sous-composants locaux ──────────────────────────────────────────────────

function BrandHeader() {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.md, marginTop: theme.space.lg }}>
      <View
        style={{
          width: 40, height: 40, borderRadius: theme.radius.md,
          backgroundColor: theme.colors.accent.subtle,
          alignItems: 'center', justifyContent: 'center',
        }}
      >
        <Ionicons name="football" size={22} color={theme.colors.accent.default} />
      </View>
      <View>
        <Text variant="title">FutsalHub</Text>
        <Text variant="caption" tone="tertiary">Analyse et gestion de club</Text>
      </View>
    </View>
  );
}

function OnboardingRow({
  icon, title, description, onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  description: string;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  return (
    <Card
      variant="raised"
      padding="lg"
      onPress={onPress}
      accessibilityLabel={title}
      style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.md }}
    >
      <Ionicons name={icon} size={22} color={theme.colors.accent.default} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="headline">{title}</Text>
        <Text variant="caption" tone="tertiary">{description}</Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={theme.colors.text.tertiary} />
    </Card>
  );
}
