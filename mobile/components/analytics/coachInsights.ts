/** Miroir de app/webapp/manager/analytics/coachInsights.tsx. « Analyse du coach adjoint » : règles qui commentent les chiffres. */
import type Ionicons from '@expo/vector-icons/Ionicons';
import type { Player } from '../../types';
import { totalShots } from './aggregate';
import { MIN_COMBO_SEC, type ComboStats } from './combos';
import type { DetailKey } from './dashboardUi';
import { abbrevName, fmtTime, type PlayerStats } from './playerStats';
import type { Signal } from './teamDashboard';

type IconName = keyof typeof Ionicons.glyphMap;

type InsightLevel = 'positive' | 'warning' | 'alert' | 'info';
export interface Insight { level: InsightLevel; icon: IconName; title: string; body: string; target?: DetailKey }

const comma = (v: number) => v.toFixed(1).replace('.', ',');
/** Sous une demi-heure ensemble, une association reste une piste, pas une certitude. */
const SHORT_COMBO_SEC = 1800;

export function generateInsights(
  stats: PlayerStats[],
  ts: { played: number; wins: number; losses: number; goalsFor: number; goalsAgainst: number; cleanSheets: number; form: string[] },
  goalsByType: { key: string; label: string; scored: number; conceded: number }[],
): Insight[] {
  const out: Insight[] = [];
  if (ts.played < 2) return out;

  if (ts.form.length >= 3) {
    const r = ts.form.slice(0, 3);
    if (r.filter(x => x === 'W').length >= 3)
      out.push({ level: 'positive', icon: 'flame-outline', target: 'matches', title: 'Série de victoires', body: `3 victoires consécutives, la dynamique est excellente. Profitez-en pour renforcer la rigueur défensive.` });
    else if (r.filter(x => x === 'L').length >= 3)
      out.push({ level: 'alert', icon: 'warning-outline', target: 'matches', title: 'Série difficile', body: `3 défaites consécutives. Recréez des situations de succès à l'entraînement pour restaurer la confiance.` });
    else if (r.filter(x => x === 'W').length >= 2)
      out.push({ level: 'positive', icon: 'trending-up-outline', target: 'matches', title: 'Bonne dynamique', body: `2 victoires sur les 3 derniers matchs. Maintenez l'intensité à l'entraînement.` });
  }

  const avgFor = ts.goalsFor / ts.played;
  if (avgFor >= 3)
    out.push({ level: 'positive', icon: 'football-outline', target: 'matches', title: 'Attaque prolifique', body: `${comma(avgFor)} buts par match en moyenne. Veillez à ne pas négliger l'équilibre défensif.` });
  else if (avgFor < 1 && ts.played >= 3)
    out.push({ level: 'alert', icon: 'locate-outline', target: 'efficiency', title: 'Manque de réalisme', body: `Moins d'un but par match (${comma(avgFor)} en moyenne). Travaillez les situations de finition.` });

  const avgAgainst = ts.goalsAgainst / ts.played;
  if (avgAgainst >= 3)
    out.push({ level: 'alert', icon: 'shield-outline', target: 'matches', title: 'Défense à consolider', body: `${comma(avgAgainst)} buts encaissés par match. Analysez les transitions défensives et les CPA concédés.` });
  else if (ts.cleanSheets / ts.played >= 0.4)
    out.push({ level: 'positive', icon: 'shield-checkmark-outline', target: 'matches', title: 'Solidité défensive', body: `${ts.cleanSheets} clean sheet(s) sur ${ts.played} matchs (${Math.round(ts.cleanSheets / ts.played * 100)}%). La défense est le socle de l'équipe.` });

  const withGoals = stats.filter(p => p.goals > 0);
  if (withGoals.length > 0 && ts.goalsFor >= 5) {
    const top = [...withGoals].sort((a, b) => b.goals - a.goals)[0];
    const share = Math.round((top.goals / ts.goalsFor) * 100);
    if (share >= 40)
      out.push({ level: 'warning', icon: 'flash-outline', target: 'players', title: `Dépendance à ${abbrevName(top.playerName)}`, body: `${top.playerName} représente ${share}% des buts. Impliquez d'autres profils dans la finition.` });
  }

  const active = stats.filter(p => p.matchesPlayed >= 2 && p.totalTimeSeconds > 0);
  if (active.length > 0) {
    const top = [...active].sort((a, b) => (b.recovery / b.matchesPlayed) - (a.recovery / a.matchesPlayed))[0];
    const rpm = top.recovery / top.matchesPlayed;
    if (rpm >= 2)
      out.push({ level: 'info', icon: 'refresh-outline', target: 'players', title: `${abbrevName(top.playerName)}, moteur du pressing`, body: `${top.recovery} récupérations en ${top.matchesPlayed} matchs (${comma(rpm)} par match). Construisez votre pressing autour de son activité.` });
  }

  if (active.length > 0) {
    const top = [...active].sort((a, b) => (b.ball_loss / b.matchesPlayed) - (a.ball_loss / a.matchesPlayed))[0];
    const lpm = top.ball_loss / top.matchesPlayed;
    if (lpm >= 3)
      out.push({ level: 'warning', icon: 'trending-down-outline', target: 'players', title: 'Pertes de balle à corriger', body: `${top.playerName} perd en moyenne ${comma(lpm)} ballons par match. Travaillez la conservation sous pression.` });
  }

  const totalGoals = stats.reduce((s, p) => s + p.goals, 0);
  const shotsTotal = stats.reduce((s, p) => s + totalShots(p), 0);
  if (shotsTotal >= 10) {
    const conv = Math.round((totalGoals / shotsTotal) * 100);
    if (conv >= 35)
      out.push({ level: 'positive', icon: 'locate-outline', target: 'efficiency', title: 'Excellent taux de conversion', body: `${conv}% des tirs finissent au fond (${totalGoals}/${shotsTotal}). La finition est un point fort collectif.` });
    else if (conv < 15)
      out.push({ level: 'warning', icon: 'alert-circle-outline', target: 'efficiency', title: 'Taux de conversion faible', body: `${conv}% de conversion (${totalGoals}/${shotsTotal}). Priorisez la qualité des situations et le dernier geste.` });
  }

  const worst = [...goalsByType].sort((a, b) => b.conceded - a.conceded)[0];
  if (worst?.conceded >= 2)
    out.push({ level: 'warning', icon: 'search-outline', target: 'types', title: `Vulnérabilité en ${worst.label}`, body: `${worst.conceded} buts encaissés en ${worst.label.toLowerCase()}. Point défensif à travailler en priorité.` });

  const underused = stats.filter(p => p.plusMinusGoals >= 2 && p.matchesPlayed >= 2 && p.totalTimeSeconds < 600 * p.matchesPlayed);
  if (underused.length > 0) {
    const p = underused[0];
    out.push({ level: 'info', icon: 'bulb-outline', target: 'players', title: `${abbrevName(p.playerName)} à valoriser`, body: `+/- de +${p.plusMinusGoals} en ${p.matchesPlayed} matchs avec peu de temps de jeu. Sa présence sur le terrain est statistiquement bénéfique.` });
  }

  return out;
}

export function generateComboInsightCards(
  allStats: Map<string, ComboStats>,
  playerById: Map<string, Player>,
): Insight[] {
  const getName = (id: string) => {
    const p = playerById.get(id);
    return p ? abbrevName(`${p.first_name} ${p.last_name}`) : id.slice(0, 6);
  };
  const fmt = (ids: string[]) => ids.map(getName).join(' · ');
  const bySize = (size: number) =>
    Array.from(allStats.values())
      .filter(c => c.playerIds.length === size && c.sharedTimeSec >= MIN_COMBO_SEC)
      .sort((a, b) => b.pmGoalsPerMin - a.pmGoalsPerMin);
  const LABEL: Record<number, string> = { 2: 'Duo', 3: 'Trio', 4: 'Ligne' };
  const ICON: Record<number, IconName> = { 2: 'flash-outline', 3: 'triangle-outline', 4: 'link-outline' };
  const out: Insight[] = [];
  for (const size of [4, 3, 2]) {
    const best = bySize(size)[0];
    if (!best) continue;
    if (best.pmGoalsPerMin >= 0.08) {
      out.push({ level: 'positive', icon: ICON[size],
        target: 'combos', title: `${LABEL[size]} efficace : ${fmt(best.playerIds)}`,
        body: `+${best.pmGoals} en ${fmtTime(best.sharedTimeSec)} ensemble. ${best.sharedTimeSec < SHORT_COMBO_SEC ? 'Peu de recul : à revoir plus longtemps.' : 'À privilégier.'}` });
    } else if (best.pmShotsPerMin >= 0.2 && best.pmGoalsPerMin >= 0) {
      out.push({ level: 'info', icon: 'locate-outline',
        target: 'combos', title: `${LABEL[size]} dominant au tir : ${fmt(best.playerIds)}`,
        body: `${best.pmShots} tirs de plus que l'adversaire en ${fmtTime(best.sharedTimeSec)} ensemble.` });
    }
  }
  const worst = Array.from(allStats.values())
    .filter(c => c.playerIds.length === 2 && c.sharedTimeSec >= MIN_COMBO_SEC && c.pmGoalsPerMin <= -0.1)
    .sort((a, b) => a.pmGoalsPerMin - b.pmGoalsPerMin)[0];
  if (worst) out.push({ level: 'warning', icon: 'warning-outline',
    target: 'combos', title: `Duo à surveiller : ${fmt(worst.playerIds)}`,
    body: `−${Math.abs(worst.pmGoals)} en ${fmtTime(worst.sharedTimeSec)} ensemble. Regardez les buts encaissés avec eux.` });
  return out;
}

const SIGNAL_TARGETS = { type: 'types', period: 'periods', efficiency: 'efficiency' } as const;

/** Écarts chiffrés d'abord, puis les commentaires qui ne les répètent pas. */
export function mergeInsights(signals: Signal[], insights: Insight[]): Insight[] {
  const weakType = signals.some((s) => s.kind === 'type' && s.tone === 'alert');
  return [
    ...signals.map((s): Insight => ({
      level: s.tone === 'alert' ? 'alert' : 'positive',
      icon: s.tone === 'alert' ? 'warning-outline' : 'trending-up-outline',
      title: s.title, body: s.body, target: SIGNAL_TARGETS[s.kind],
    })),
    ...insights.filter((i) => !(weakType && i.target === 'types')),
  ];
}
