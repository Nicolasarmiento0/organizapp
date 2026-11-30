import type { HabitLogRecord, HabitRecord } from '@organiza/shared/schema';
import {
  computeConsoleAnalytics,
  computeWeeklyScoreTotals,
} from './streakEngine';

export type HabitBadgeIconName =
  | 'Sparkles'
  | 'CheckCircle2'
  | 'Flame'
  | 'Zap'
  | 'Trophy'
  | 'Target'
  | 'TrendingUp'
  | 'Shield'
  | 'Award'
  | 'Crown'
  | 'Star'
  | 'Calendar';

export type HabitBadgeCategory = 'streaks' | 'milestones';

export type HabitBadgeTier =
  | 'bronze'
  | 'silver'
  | 'gold'
  | 'platinum'
  | 'diamond';

export interface HabitBadgeTierMeta {
  label: string;
  glowColor: string;
  borderColor: string;
  surfaceTint: string;
  shimmerColor: string;
  confettiColors: readonly string[];
}

export const BADGE_TIER_META: Record<HabitBadgeTier, HabitBadgeTierMeta> = {
  bronze: {
    label: 'Inicial',
    glowColor: 'rgba(250, 107, 107, 0.24)',
    borderColor: 'rgba(250, 107, 107, 0.36)',
    surfaceTint: 'rgba(250, 107, 107, 0.13)',
    shimmerColor: 'rgba(255, 255, 255, 0.52)',
    confettiColors: ['#FA6B6B', '#F59E7A', '#F5F7FA'],
  },
  silver: {
    label: 'Constante',
    glowColor: 'rgba(63, 185, 132, 0.24)',
    borderColor: 'rgba(63, 185, 132, 0.38)',
    surfaceTint: 'rgba(63, 185, 132, 0.14)',
    shimmerColor: 'rgba(255, 255, 255, 0.58)',
    confettiColors: ['#3FB984', '#949AA6', '#FA6B6B', '#F5F7FA'],
  },
  gold: {
    label: 'Élite',
    glowColor: 'rgba(212, 160, 84, 0.28)',
    borderColor: 'rgba(212, 160, 84, 0.44)',
    surfaceTint: 'rgba(212, 160, 84, 0.15)',
    shimmerColor: 'rgba(255, 245, 214, 0.68)',
    confettiColors: ['#D4A054', '#FA6B6B', '#F7D08A', '#F5F7FA'],
  },
  platinum: {
    label: 'Maestro',
    glowColor: 'rgba(203, 213, 225, 0.30)',
    borderColor: 'rgba(203, 213, 225, 0.48)',
    surfaceTint: 'rgba(148, 163, 184, 0.18)',
    shimmerColor: 'rgba(255, 255, 255, 0.72)',
    confettiColors: ['#E2E8F0', '#FA6B6B', '#3FB984', '#D4A054'],
  },
  diamond: {
    label: 'Leyenda',
    glowColor: 'rgba(250, 107, 107, 0.34)',
    borderColor: 'rgba(212, 160, 84, 0.58)',
    surfaceTint: 'rgba(250, 107, 107, 0.18)',
    shimmerColor: 'rgba(255, 255, 255, 0.78)',
    confettiColors: ['#FA6B6B', '#D4A054', '#3FB984', '#FFFFFF'],
  },
};

export interface HabitBadgeProgress {
  id: string;
  title: string;
  description: string;
  category: HabitBadgeCategory;
  tier: HabitBadgeTier;
  shortTag: string;
  icon: HabitBadgeIconName;
  badgeAsset?: string | null;
  unlocked: boolean;
  current: number;
  target: number;
  progressPercent: number;
  progressLabel: string;
}

export interface BadgesSummary {
  badges: HabitBadgeProgress[];
  unlockedCount: number;
  totalCount: number;
  nextBadge: HabitBadgeProgress | null;
  totalAchievementScore: number;
  currentWeekScore: number;
  currentWeekMaxScore: number;
  weeklyGoalsMetTotal: number;
}

function buildBadge(params: {
  id: string;
  title: string;
  description: string;
  category: HabitBadgeCategory;
  tier: HabitBadgeTier;
  shortTag: string;
  icon: HabitBadgeIconName;
  current: number;
  target: number;
  unitLabel: string;
}): HabitBadgeProgress {
  const safeTarget = Math.max(1, params.target);
  const clampedCurrent = Math.max(0, Math.min(safeTarget, params.current));
  const unlocked = params.current >= safeTarget;
  const progressPercent = unlocked
    ? 100
    : Math.min(99, Math.round((clampedCurrent / safeTarget) * 100));

  const progressLabel =
    params.unitLabel === '%'
      ? `${Math.min(100, Math.max(0, params.current))}% / ${safeTarget}%`
      : `${clampedCurrent} / ${safeTarget} ${params.unitLabel}`;

  return {
    id: params.id,
    title: params.title,
    description: params.description,
    category: params.category,
    tier: params.tier,
    shortTag: params.shortTag,
    icon: params.icon,
    badgeAsset: params.icon,
    unlocked,
    current: clampedCurrent,
    target: safeTarget,
    progressPercent,
    progressLabel,
  };
}

const STREAK_LADDER: ReadonlyArray<{
  id: string;
  title: string;
  shortTag: string;
  days: number;
  icon: HabitBadgeIconName;
  tier: HabitBadgeTier;
}> = [
  { id: 'streak_1w', title: '1 Semana', shortTag: '1 sem', days: 7, icon: 'Flame', tier: 'bronze' },
  { id: 'streak_2w', title: '2 Semanas', shortTag: '2 sem', days: 14, icon: 'Flame', tier: 'bronze' },
  { id: 'streak_3w', title: '3 Semanas', shortTag: '3 sem', days: 21, icon: 'Zap', tier: 'bronze' },
  { id: 'streak_1m', title: '1 Mes', shortTag: '1 mes', days: 30, icon: 'Calendar', tier: 'silver' },
  { id: 'streak_2m', title: '2 Meses', shortTag: '2m', days: 60, icon: 'Calendar', tier: 'silver' },
  { id: 'streak_3m', title: '3 Meses', shortTag: '3m', days: 90, icon: 'Star', tier: 'gold' },
  { id: 'streak_4m', title: '4 Meses', shortTag: '4m', days: 120, icon: 'Star', tier: 'gold' },
  { id: 'streak_5m', title: '5 Meses', shortTag: '5m', days: 150, icon: 'Award', tier: 'gold' },
  { id: 'streak_6m', title: '6 Meses', shortTag: '6m', days: 180, icon: 'Award', tier: 'gold' },
  { id: 'streak_7m', title: '7 Meses', shortTag: '7m', days: 210, icon: 'Award', tier: 'platinum' },
  { id: 'streak_8m', title: '8 Meses', shortTag: '8m', days: 240, icon: 'Trophy', tier: 'platinum' },
  { id: 'streak_9m', title: '9 Meses', shortTag: '9m', days: 270, icon: 'Trophy', tier: 'platinum' },
  { id: 'streak_10m', title: '10 Meses', shortTag: '10m', days: 300, icon: 'Trophy', tier: 'platinum' },
  { id: 'streak_11m', title: '11 Meses', shortTag: '11m', days: 330, icon: 'Trophy', tier: 'platinum' },
  { id: 'streak_1y', title: '1 Año', shortTag: '1 año', days: 365, icon: 'Crown', tier: 'diamond' },
  { id: 'streak_2y', title: '2 Años', shortTag: '2 años', days: 730, icon: 'Crown', tier: 'diamond' },
  { id: 'streak_3y', title: '3 Años', shortTag: '3 años', days: 1095, icon: 'Crown', tier: 'diamond' },
];

/**
 * Evalúa las 24 insignias de cumplimiento (17 de rachas largas + 7 de logros/objetivos)
 * alimentadas por rachas reales, consistencia y puntaje semanal.
 */
export function computeHabitBadges(
  habits: HabitRecord[],
  allLogs: HabitLogRecord[],
  todayKey: string
): BadgesSummary {
  const activeLogs = allLogs.filter((l) => !l.deletedAt);
  const completedLogsCount = activeLogs.filter(
    (l) => l.status === 'completed' || l.isCompleted
  ).length;
  const totalShieldsUsed = activeLogs.filter(
    (l) => l.status === 'rest_shield'
  ).length;

  const consoleStats = computeConsoleAnalytics(habits, activeLogs, todayKey);
  const weeklyTotals = computeWeeklyScoreTotals(habits, activeLogs, todayKey);

  const milestoneBadges: HabitBadgeProgress[] = [
    buildBadge({
      id: 'first_step',
      title: 'Primer Paso',
      description: 'Completa tu primer hábito registrado.',
      category: 'milestones',
      tier: 'bronze',
      shortTag: 'Inicio',
      icon: 'Sparkles',
      current: completedLogsCount,
      target: 1,
      unitLabel: 'logro',
    }),
    buildBadge({
      id: 'weekly_goal_met',
      title: 'Meta Semanal',
      description: 'Cumple al 100% un objetivo semanal para obtener puntaje máximo.',
      category: 'milestones',
      tier: 'silver',
      shortTag: 'Meta',
      icon: 'Target',
      current: weeklyTotals.weeklyGoalsMetTotal,
      target: 1,
      unitLabel: 'meta',
    }),
    buildBadge({
      id: 'perfect_day',
      title: 'Día Perfecto',
      description: 'Cumple el 100% de tus hábitos programados en un día.',
      category: 'milestones',
      tier: 'silver',
      shortTag: '100%',
      icon: 'CheckCircle2',
      current: consoleStats.perfectDays30d,
      target: 1,
      unitLabel: 'día',
    }),
    buildBadge({
      id: 'score_250',
      title: 'Puntaje 250 pts',
      description: 'Suma 250 pts cumpliendo tus objetivos semanales y hábitos.',
      category: 'milestones',
      tier: 'gold',
      shortTag: '250 pts',
      icon: 'Zap',
      current: weeklyTotals.totalAchievementScore,
      target: 250,
      unitLabel: 'pts',
    }),
    buildBadge({
      id: 'score_750',
      title: 'Puntaje 750 pts',
      description: 'Alcanza 750 pts acumulados de cumplimiento.',
      category: 'milestones',
      tier: 'platinum',
      shortTag: '750 pts',
      icon: 'Trophy',
      current: weeklyTotals.totalAchievementScore,
      target: 750,
      unitLabel: 'pts',
    }),
    buildBadge({
      id: 'consistency_80',
      title: 'Constancia 80%',
      description: 'Alcanza al menos 80% de cumplimiento en 30 días.',
      category: 'milestones',
      tier: 'gold',
      shortTag: '80% 30D',
      icon: 'TrendingUp',
      current: consoleStats.consistency30dPercent,
      target: 80,
      unitLabel: '%',
    }),
    buildBadge({
      id: 'strategist_shield',
      title: 'Estratega',
      description: 'Protege una racha usando un Escudo de Descanso.',
      category: 'milestones',
      tier: 'silver',
      shortTag: 'Escudo',
      icon: 'Shield',
      current: totalShieldsUsed,
      target: 1,
      unitLabel: 'escudo',
    }),
  ];

  const streakBadges: HabitBadgeProgress[] = STREAK_LADDER.map((tier) =>
    buildBadge({
      id: tier.id,
      title: tier.title,
      description: `Sostén una racha de ${tier.days} días (${tier.title.toLowerCase()}) en cualquier hábito.`,
      category: 'streaks',
      tier: tier.tier,
      shortTag: tier.shortTag,
      icon: tier.icon,
      current: consoleStats.bestHistoricalStreak,
      target: tier.days,
      unitLabel: 'días',
    })
  );

  const badges = [...milestoneBadges, ...streakBadges];
  const unlockedCount = badges.filter((b) => b.unlocked).length;
  const locked = badges.filter((b) => !b.unlocked);
  const nextBadge =
    locked.length > 0
      ? [...locked].sort((a, b) => {
          if (b.progressPercent !== a.progressPercent) {
            return b.progressPercent - a.progressPercent;
          }
          return a.target - b.target;
        })[0]!
      : null;

  return {
    badges,
    unlockedCount,
    totalCount: badges.length,
    nextBadge,
    totalAchievementScore: weeklyTotals.totalAchievementScore,
    currentWeekScore: weeklyTotals.currentWeekScore,
    currentWeekMaxScore: weeklyTotals.currentWeekMaxScore,
    weeklyGoalsMetTotal: weeklyTotals.weeklyGoalsMetTotal,
  };
}
