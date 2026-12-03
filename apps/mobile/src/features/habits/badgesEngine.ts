import type { HabitLogRecord, HabitRecord } from '@organiza/shared/schema';
import {
  computeConsoleAnalytics,
  computeDayCompletionSnapshot,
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
  | 'Calendar'
  | 'Diamond'
  | 'Rocket'
  | 'Laurel'
  | 'MindShield'
  | 'MasterMedal'
  | 'EternalFlame';

export type HabitBadgeCategory = 'streaks' | 'milestones';

export type HabitBadgeTier =
  | 'bronze'
  | 'silver'
  | 'gold'
  | 'platinum'
  | 'diamond';

export interface HabitBadgeTierMeta {
  label: string;
  accentColor: string;
  ringColor: string;
  glowColor: string;
  borderColor: string;
  surfaceTint: string;
  shimmerColor: string;
  confettiColors: readonly string[];
}

/**
 * Paleta de Tiers alineada a Titanium Monochrome + Coral (#FA6B6B)
 * + Esmeralda (#3FB984 / #059669) + Dorado (#D4A054).
 */
export const BADGE_TIER_META: Record<HabitBadgeTier, HabitBadgeTierMeta> = {
  bronze: {
    label: 'Inicial',
    accentColor: '#FA6B6B',
    ringColor: 'rgba(250, 107, 107, 0.55)',
    glowColor: 'rgba(250, 107, 107, 0.26)',
    borderColor: 'rgba(250, 107, 107, 0.40)',
    surfaceTint: 'rgba(250, 107, 107, 0.13)',
    shimmerColor: 'rgba(255, 255, 255, 0.54)',
    confettiColors: ['#FA6B6B', '#F59E7A', '#F5F7FA'],
  },
  silver: {
    label: 'Constante',
    accentColor: '#3FB984',
    ringColor: 'rgba(63, 185, 132, 0.60)',
    glowColor: 'rgba(63, 185, 132, 0.28)',
    borderColor: 'rgba(63, 185, 132, 0.44)',
    surfaceTint: 'rgba(63, 185, 132, 0.14)',
    shimmerColor: 'rgba(218, 255, 238, 0.62)',
    confettiColors: ['#3FB984', '#059669', '#CBD5E1', '#F5F7FA'],
  },
  gold: {
    label: 'Élite',
    accentColor: '#D4A054',
    ringColor: 'rgba(212, 160, 84, 0.68)',
    glowColor: 'rgba(212, 160, 84, 0.30)',
    borderColor: 'rgba(212, 160, 84, 0.50)',
    surfaceTint: 'rgba(212, 160, 84, 0.15)',
    shimmerColor: 'rgba(255, 245, 214, 0.70)',
    confettiColors: ['#D4A054', '#F7D08A', '#FA6B6B', '#F5F7FA'],
  },
  platinum: {
    label: 'Maestro',
    accentColor: '#CBD5E1',
    ringColor: 'rgba(226, 232, 240, 0.70)',
    glowColor: 'rgba(203, 213, 225, 0.34)',
    borderColor: 'rgba(203, 213, 225, 0.54)',
    surfaceTint: 'rgba(148, 163, 184, 0.18)',
    shimmerColor: 'rgba(255, 255, 255, 0.76)',
    confettiColors: ['#E2E8F0', '#3FB984', '#D4A054', '#FA6B6B'],
  },
  diamond: {
    label: 'Leyenda',
    accentColor: '#D4A054',
    ringColor: 'rgba(212, 160, 84, 0.85)',
    glowColor: 'rgba(212, 160, 84, 0.40)',
    borderColor: 'rgba(212, 160, 84, 0.66)',
    surfaceTint: 'rgba(250, 107, 107, 0.16)',
    shimmerColor: 'rgba(255, 250, 235, 0.84)',
    confettiColors: ['#D4A054', '#FA6B6B', '#3FB984', '#FFFFFF'],
  },
};

export interface HabitBadgeProgress {
  id: string;
  order: number;
  title: string;
  /** Frase motivadora (alias de motivationalPhrase para compatibilidad) */
  description: string;
  motivationalPhrase: string;
  /** Condición legible del logro (ej. "21 días de racha", "1.500 pts acumulados") */
  conditionLabel: string;
  /** Subtítulo o barra compacta (ej. "Semana perfecta", "258 / 750 pts", "10% / 95%") */
  subtitleLabel: string;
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
  dailyPerfectStreak: number;
}

export function formatSpanishInt(value: number): string {
  const safe = Math.max(0, Math.round(value));
  return String(safe).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function buildBadge(params: {
  id: string;
  order: number;
  title: string;
  motivationalPhrase: string;
  conditionLabel: string;
  subtitleOverride?: string;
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
    params.subtitleOverride !== undefined
      ? params.subtitleOverride
      : params.unitLabel === '%'
        ? `${Math.min(100, Math.max(0, Math.round(params.current)))}% / ${safeTarget}%`
        : `${formatSpanishInt(clampedCurrent)} / ${formatSpanishInt(safeTarget)} ${params.unitLabel}`;

  const subtitleLabel = params.subtitleOverride ?? progressLabel;

  return {
    id: params.id,
    order: params.order,
    title: params.title,
    description: params.motivationalPhrase,
    motivationalPhrase: params.motivationalPhrase,
    conditionLabel: params.conditionLabel,
    subtitleLabel,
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
  order: number;
  id: string;
  days: number;
  title: string;
  shortTag: string;
  conditionLabel: string;
  motivationalPhrase: string;
  icon: HabitBadgeIconName;
  tier: HabitBadgeTier;
}> = [
  {
    order: 1,
    id: 'streak_1d',
    days: 1,
    title: 'Primer Paso',
    shortTag: '1d',
    conditionLabel: '1 día de racha',
    motivationalPhrase: 'Todo gran cambio empieza con una sola acción.',
    icon: 'Sparkles',
    tier: 'bronze',
  },
  {
    order: 2,
    id: 'streak_3d',
    days: 3,
    title: 'Chispa Inicial',
    shortTag: '3d',
    conditionLabel: '3 días de racha',
    motivationalPhrase: 'Ya encendiste el motor, no lo dejes enfriar.',
    icon: 'Zap',
    tier: 'bronze',
  },
  {
    order: 3,
    id: 'streak_7d',
    days: 7,
    title: '1 Semana',
    shortTag: '7d',
    conditionLabel: '7 días de racha',
    motivationalPhrase: '¡7 días seguidos! Sigue así, vas por buen camino.',
    icon: 'Flame',
    tier: 'bronze',
  },
  {
    order: 4,
    id: 'streak_14d',
    days: 14,
    title: '2 Semanas',
    shortTag: '14d',
    conditionLabel: '14 días de racha',
    motivationalPhrase: 'Dos semanas firmes. La disciplina empieza a notarse.',
    icon: 'Flame',
    tier: 'bronze',
  },
  {
    order: 5,
    id: 'streak_21d',
    days: 21,
    title: 'Hábito Forjado',
    shortTag: '21d',
    conditionLabel: '21 días de racha',
    motivationalPhrase: '21 días: tu mente ya lo está volviendo rutina.',
    icon: 'CheckCircle2',
    tier: 'silver',
  },
  {
    order: 6,
    id: 'streak_30d',
    days: 30,
    title: 'Mes Imparable',
    shortTag: '30d',
    conditionLabel: '30 días de racha',
    motivationalPhrase: 'Un mes completo cumpliendo. ¡Eres imparable!',
    icon: 'Calendar',
    tier: 'silver',
  },
  {
    order: 7,
    id: 'streak_45d',
    days: 45,
    title: 'Ritmo de Acero',
    shortTag: '45d',
    conditionLabel: '45 días de racha',
    motivationalPhrase: '45 días sin excusas. Tu constancia pesa oro.',
    icon: 'Shield',
    tier: 'silver',
  },
  {
    order: 8,
    id: 'streak_60d',
    days: 60,
    title: 'Dos Meses Top',
    shortTag: '60d',
    conditionLabel: '60 días de racha',
    motivationalPhrase: '60 días seguidos. Ya es parte de quién eres.',
    icon: 'Calendar',
    tier: 'silver',
  },
  {
    order: 9,
    id: 'streak_75d',
    days: 75,
    title: 'Casi Perfecto',
    shortTag: '75d',
    conditionLabel: '75 días de racha',
    motivationalPhrase: '¡Casi logras el hábito perfecto! No sueltes ahora.',
    icon: 'Target',
    tier: 'gold',
  },
  {
    order: 10,
    id: 'streak_90d',
    days: 90,
    title: 'Hábito Perfecto',
    shortTag: '90d',
    conditionLabel: '90 días de racha',
    motivationalPhrase: '90 días: el hábito está consolidado al 100%.',
    icon: 'Star',
    tier: 'gold',
  },
  {
    order: 11,
    id: 'streak_120d',
    days: 120,
    title: 'Cuatro Meses Pro',
    shortTag: '120d',
    conditionLabel: '120 días de racha',
    motivationalPhrase: '120 días de pura disciplina y enfoque.',
    icon: 'Award',
    tier: 'gold',
  },
  {
    order: 12,
    id: 'streak_150d',
    days: 150,
    title: 'Mente Blindada',
    shortTag: '150d',
    conditionLabel: '150 días de racha',
    motivationalPhrase: '150 días. Nada ni nadie frena tu progreso.',
    icon: 'MindShield',
    tier: 'gold',
  },
  {
    order: 13,
    id: 'streak_180d',
    days: 180,
    title: 'Medio Año Élite',
    shortTag: '180d',
    conditionLabel: '180 días de racha',
    motivationalPhrase: '6 meses seguidos. Estás en otro nivel.',
    icon: 'MasterMedal',
    tier: 'platinum',
  },
  {
    order: 14,
    id: 'streak_240d',
    days: 240,
    title: 'Voluntad Pura',
    shortTag: '240d',
    conditionLabel: '240 días de racha',
    motivationalPhrase: '240 días demostrando de qué estás hecho.',
    icon: 'EternalFlame',
    tier: 'platinum',
  },
  {
    order: 15,
    id: 'streak_300d',
    days: 300,
    title: 'A un Paso del Año',
    shortTag: '300d',
    conditionLabel: '300 días de racha',
    motivationalPhrase: '300 días. La cima anual está a la vista.',
    icon: 'Rocket',
    tier: 'platinum',
  },
  {
    order: 16,
    id: 'streak_365d',
    days: 365,
    title: 'Año Legendario',
    shortTag: '365d',
    conditionLabel: '365 días de racha',
    motivationalPhrase: '¡365 días! Un año entero de dominio absoluto.',
    icon: 'Crown',
    tier: 'diamond',
  },
  {
    order: 17,
    id: 'streak_500d',
    days: 500,
    title: 'Inquebrantable',
    shortTag: '500+',
    conditionLabel: '500+ días de racha',
    motivationalPhrase: 'Más de 500 días. Eres una leyenda de la constancia.',
    icon: 'Diamond',
    tier: 'diamond',
  },
];

/**
 * Evalúa exactamente las 24 insignias de cumplimiento (17 de rachas + 7 de metas,
 * puntaje acumulado y constancia global) alimentadas por métricas reales.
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

  const consoleStats = computeConsoleAnalytics(habits, activeLogs, todayKey);
  const weeklyTotals = computeWeeklyScoreTotals(habits, activeLogs, todayKey);
  const daySnap = computeDayCompletionSnapshot(habits, activeLogs, todayKey);

  const effectiveBestStreak = Math.max(
    consoleStats.bestHistoricalStreak,
    completedLogsCount > 0 ? 1 : 0
  );

  const streakBadges: HabitBadgeProgress[] = STREAK_LADDER.map((item) =>
    buildBadge({
      id: item.id,
      order: item.order,
      title: item.title,
      motivationalPhrase: item.motivationalPhrase,
      conditionLabel: item.conditionLabel,
      category: 'streaks',
      tier: item.tier,
      shortTag: item.shortTag,
      icon: item.icon,
      current: effectiveBestStreak,
      target: item.days,
      unitLabel: item.days === 1 ? 'día' : 'días',
    })
  );

  const weeklyGoalMet = weeklyTotals.weeklyGoalsMetTotal >= 1;
  const milestoneBadges: HabitBadgeProgress[] = [
    buildBadge({
      id: 'weekly_goal_met',
      order: 18,
      title: 'Meta Semanal',
      motivationalPhrase: 'Cerraste la semana cumpliendo todo lo propuesto.',
      conditionLabel: '100% meta semanal',
      subtitleOverride: weeklyGoalMet ? 'Semana perfecta' : '0 / 1 semana',
      category: 'milestones',
      tier: 'silver',
      shortTag: '100%',
      icon: 'Target',
      current: weeklyTotals.weeklyGoalsMetTotal,
      target: 1,
      unitLabel: 'semana',
    }),
    buildBadge({
      id: 'score_250',
      order: 19,
      title: 'Buen Impulso',
      motivationalPhrase: 'Primer gran hito de esfuerzo alcanzado. ¡Sigue así!',
      conditionLabel: '250 pts acumulados',
      category: 'milestones',
      tier: 'bronze',
      shortTag: '250',
      icon: 'Sparkles',
      current: weeklyTotals.totalAchievementScore,
      target: 250,
      unitLabel: 'pts',
    }),
    buildBadge({
      id: 'score_750',
      order: 20,
      title: 'Energía Pura',
      motivationalPhrase: 'Tu ritmo de trabajo está dando frutos reales.',
      conditionLabel: '750 pts acumulados',
      category: 'milestones',
      tier: 'silver',
      shortTag: '750',
      icon: 'Zap',
      current: weeklyTotals.totalAchievementScore,
      target: 750,
      unitLabel: 'pts',
    }),
    buildBadge({
      id: 'score_1500',
      order: 21,
      title: 'Nivel Maestro',
      motivationalPhrase: 'Dominas tu rutina con resultados constantes.',
      conditionLabel: '1.500 pts acumulados',
      category: 'milestones',
      tier: 'gold',
      shortTag: '1.5K',
      icon: 'MasterMedal',
      current: weeklyTotals.totalAchievementScore,
      target: 1500,
      unitLabel: 'pts',
    }),
    buildBadge({
      id: 'score_3000',
      order: 22,
      title: 'Leyenda Total',
      motivationalPhrase: 'Un historial de cumplimiento digno de admirar.',
      conditionLabel: '3.000 pts acumulados',
      category: 'milestones',
      tier: 'diamond',
      shortTag: '3K',
      icon: 'Trophy',
      current: weeklyTotals.totalAchievementScore,
      target: 3000,
      unitLabel: 'pts',
    }),
    buildBadge({
      id: 'consistency_80',
      order: 23,
      title: 'Constancia 80%',
      motivationalPhrase: 'Tu promedio demuestra compromiso real día a día.',
      conditionLabel: '80% constancia global',
      category: 'milestones',
      tier: 'gold',
      shortTag: '80%',
      icon: 'TrendingUp',
      current: consoleStats.consistency30dPercent,
      target: 80,
      unitLabel: '%',
    }),
    buildBadge({
      id: 'consistency_95',
      order: 24,
      title: 'Perfección Total',
      motivationalPhrase: 'Rozando la excelencia absoluta en cada jornada.',
      conditionLabel: '95% constancia global',
      category: 'milestones',
      tier: 'diamond',
      shortTag: '95%',
      icon: 'Laurel',
      current: consoleStats.consistency30dPercent,
      target: 95,
      unitLabel: '%',
    }),
  ];

  const badges = [...streakBadges, ...milestoneBadges];
  const unlockedCount = badges.filter((b) => b.unlocked).length;
  const locked = badges.filter((b) => !b.unlocked);
  const nextBadge =
    locked.length > 0
      ? [...locked].sort((a, b) => {
          if (b.progressPercent !== a.progressPercent) {
            return b.progressPercent - a.progressPercent;
          }
          return a.order - b.order;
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
    dailyPerfectStreak: daySnap.perfectDayStreak,
  };
}
