import React, { useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  Award,
  Calendar,
  CheckCircle2,
  Crown,
  CrownStar,
  Diamond,
  Flame,
  Rocket,
  Shield,
  Sparkles,
  Star,
  Target,
  TrendingUp,
  Trophy,
  Zap,
  type AppIcon,
} from '../../components/icons';
import { radii, spacing, typography } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import { LiquidGlassCard } from '../../components/glass/LiquidGlassCard';
import { AnimatedBadgeMedallion } from './AnimatedBadgeMedallion';
import { replayBadgeCelebration } from './badgeCelebration';
import {
  BADGE_TIER_META,
  formatSpanishInt,
  type BadgesSummary,
  type HabitBadgeCategory,
  type HabitBadgeIconName,
  type HabitBadgeProgress,
} from './badgesEngine';

const BADGE_ICON_MAP: Record<HabitBadgeIconName, AppIcon> = {
  Sparkles,
  CheckCircle2,
  Flame,
  Zap,
  Trophy,
  Target,
  TrendingUp,
  Shield,
  Award,
  Crown,
  Star,
  Calendar,
  Diamond,
  Rocket,
  Laurel: CrownStar,
  MindShield: Shield,
  MasterMedal: Award,
  EternalFlame: Flame,
};

export function resolveBadgeIcon(name: HabitBadgeIconName): AppIcon {
  return BADGE_ICON_MAP[name] ?? Trophy;
}

type BadgeFilterTab = 'all' | HabitBadgeCategory;

export interface HabitBadgesPanelProps {
  summary: BadgesSummary;
}

export const HabitBadgesPanel: React.FC<HabitBadgesPanelProps> = ({
  summary,
}) => {
  const { width } = useWindowDimensions();
  const isWide = width >= 640;
  const { theme, isDark } = useTheme();
  const [filterTab, setFilterTab] = useState<BadgeFilterTab>('all');
  const [expanded, setExpanded] = useState(false);
  const [selectedBadgeId, setSelectedBadgeId] = useState<string | null>(
    () => summary.nextBadge?.id ?? summary.badges[0]?.id ?? null
  );
  const [hoveredBadgeId, setHoveredBadgeId] = useState<string | null>(null);
  const [tapBounceMap, setTapBounceMap] = useState<Record<string, number>>({});

  const triggerBadgeReplay = (badge: HabitBadgeProgress) => {
    setSelectedBadgeId(badge.id);
    if (badge.unlocked) {
      setTapBounceMap((prev) => ({
        ...prev,
        [badge.id]: (prev[badge.id] ?? 0) + 1,
      }));
      replayBadgeCelebration(badge);
    }
  };

  const filteredBadges = useMemo(() => {
    const pool =
      filterTab === 'all'
        ? summary.badges
        : summary.badges.filter((b) => b.category === filterTab);

    if (filterTab === 'streaks') {
      return [...pool].sort((a, b) => a.order - b.order);
    }

    return [...pool].sort((a, b) => {
      if (a.unlocked !== b.unlocked) return a.unlocked ? -1 : 1;
      if (!a.unlocked && b.progressPercent !== a.progressPercent) {
        return b.progressPercent - a.progressPercent;
      }
      return a.order - b.order;
    });
  }, [summary.badges, filterTab]);

  const visibleBadges = useMemo(() => {
    if (expanded || filteredBadges.length <= 8) return filteredBadges;
    return filteredBadges.slice(0, 8);
  }, [expanded, filteredBadges]);

  const inspectedBadge = useMemo<HabitBadgeProgress | null>(() => {
    const activeId = hoveredBadgeId ?? selectedBadgeId;
    return (
      summary.badges.find((b) => b.id === activeId) ??
      summary.nextBadge ??
      summary.badges[0] ??
      null
    );
  }, [summary, hoveredBadgeId, selectedBadgeId]);

  const emeraldColor = isDark ? '#3FB984' : '#059669';

  return (
    <LiquidGlassCard style={styles.card} contentStyle={styles.content}>
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={styles.headerTitleCol}>
          <Text style={[styles.title, { color: theme.textPrimary }]}>
            Insignias de Cumplimiento
          </Text>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
            {formatSpanishInt(summary.totalAchievementScore)} pts acumulados
            {summary.currentWeekMaxScore > 0
              ? ` · Semana: ${summary.currentWeekScore}/${summary.currentWeekMaxScore} pts`
              : ''}
          </Text>
        </View>

        <View
          style={[
            styles.counterPill,
            {
              backgroundColor: theme.accentPrimarySoft,
              borderColor: theme.accentPrimaryBorder,
            },
          ]}
        >
          <Trophy size={12} color={theme.accentPrimaryLink} strokeWidth={2.1} />
          <Text style={[styles.counterText, { color: theme.accentPrimaryLink }]}>
            {summary.unlockedCount}/{summary.totalCount}
          </Text>
        </View>
      </View>

      {/* Filtros de categoría */}
      <View style={styles.tabsRow}>
        {(
          [
            { key: 'all' as const, label: `Todas (${summary.badges.length})` },
            {
              key: 'streaks' as const,
              label: `Rachas (${summary.badges.filter((b) => b.category === 'streaks').length})`,
            },
            {
              key: 'milestones' as const,
              label: `Logros (${summary.badges.filter((b) => b.category === 'milestones').length})`,
            },
          ]
        ).map((tab) => {
          const active = filterTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              onPress={() => {
                setFilterTab(tab.key);
                setExpanded(false);
              }}
              style={[
                styles.tabChip,
                {
                  backgroundColor: active
                    ? theme.accentPrimarySoft
                    : theme.pillBg,
                  borderColor: active
                    ? theme.accentPrimaryBorder
                    : theme.glassBorder,
                },
              ]}
            >
              <Text
                style={[
                  styles.tabChipText,
                  {
                    color: active
                      ? theme.accentPrimaryLink
                      : theme.textSecondary,
                  },
                ]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Grilla de Insignias */}
      <View style={styles.grid}>
        {visibleBadges.map((badge, idx) => {
          const isSelected = inspectedBadge?.id === badge.id;
          const tierMeta = BADGE_TIER_META[badge.tier];
          const tierAccent =
            badge.tier === 'platinum' && !isDark
              ? theme.textPrimary
              : tierMeta.accentColor;

          const webTooltipProps =
            Platform.OS === 'web'
              ? ({
                  title: `${badge.title} (${badge.conditionLabel}) — ${badge.motivationalPhrase}`,
                } as Record<string, string>)
              : undefined;

          return (
            <Pressable
              key={badge.id}
              onPress={() => triggerBadgeReplay(badge)}
              onHoverIn={() => setHoveredBadgeId(badge.id)}
              onHoverOut={() =>
                setHoveredBadgeId((prev) => (prev === badge.id ? null : prev))
              }
              accessibilityLabel={`${badge.title}. ${badge.motivationalPhrase}`}
              {...webTooltipProps}
              style={[
                styles.badgeTile,
                {
                  width: isWide ? '23.2%' : '48%',
                  minWidth: isWide ? 0 : 132,
                  backgroundColor: theme.cardElevated,
                  borderColor: isSelected
                    ? theme.accentPrimary
                    : badge.unlocked
                      ? tierMeta.borderColor
                      : theme.glassBorder,
                },
              ]}
            >
              <AnimatedBadgeMedallion
                badge={badge}
                size={52}
                index={idx}
                replayTick={tapBounceMap[badge.id] ?? 0}
                showShortTag
              />

              <Text
                style={[
                  styles.badgeTitle,
                  {
                    color: badge.unlocked
                      ? theme.textPrimary
                      : theme.textSecondary,
                  },
                ]}
                numberOfLines={1}
              >
                {badge.title}
              </Text>

              {badge.unlocked ? (
                <View
                  style={[
                    styles.tierMiniPill,
                    {
                      backgroundColor: tierMeta.surfaceTint,
                      borderColor: tierMeta.borderColor,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.unlockedTag,
                      { color: tierAccent },
                    ]}
                    numberOfLines={1}
                  >
                    {badge.id === 'weekly_goal_met'
                      ? badge.subtitleLabel
                      : tierMeta.label}
                  </Text>
                </View>
              ) : (
                <View style={styles.miniProgressWrap}>
                  <View
                    style={[
                      styles.miniProgressTrack,
                      { backgroundColor: theme.pillBg },
                    ]}
                  >
                    <View
                      style={[
                        styles.miniProgressFill,
                        {
                          width: `${Math.max(6, badge.progressPercent)}%`,
                          backgroundColor:
                            badge.progressPercent >= 75
                              ? emeraldColor
                              : theme.accentPrimary,
                        },
                      ]}
                    />
                  </View>
                  <Text
                    style={[styles.progressMiniLabel, { color: theme.textMuted }]}
                    numberOfLines={1}
                  >
                    {badge.subtitleLabel}
                  </Text>
                </View>
              )}
            </Pressable>
          );
        })}
      </View>

      {/* Expandir / Colapsar */}
      {filteredBadges.length > 8 ? (
        <Pressable
          onPress={() => setExpanded((prev) => !prev)}
          style={[
            styles.expandBtn,
            {
              backgroundColor: theme.pillBg,
              borderColor: theme.glassBorder,
            },
          ]}
        >
          <Text
            style={[styles.expandBtnText, { color: theme.textPrimary }]}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {expanded
              ? 'Ver menos'
              : `Ver todas (${filteredBadges.length} insignias)`}
          </Text>
        </Pressable>
      ) : null}

      {/* Strip de detalle / tooltip editorial */}
      {inspectedBadge ? (
        <View
          style={[
            styles.detailStrip,
            {
              backgroundColor: theme.cardElevated,
              borderColor: inspectedBadge.unlocked
                ? BADGE_TIER_META[inspectedBadge.tier].borderColor
                : theme.glassBorder,
            },
          ]}
        >
          <Pressable
            onPress={() => {
              if (inspectedBadge.unlocked) {
                triggerBadgeReplay(inspectedBadge);
              }
            }}
            disabled={!inspectedBadge.unlocked}
          >
            <AnimatedBadgeMedallion
              badge={inspectedBadge}
              size={56}
              replayTick={tapBounceMap[inspectedBadge.id] ?? 0}
              showShimmer
              enableFloat
              showShortTag
            />
          </Pressable>
          <View style={styles.detailTextCol}>
            <View style={styles.detailTitleRow}>
              <Text style={[styles.detailTitle, { color: theme.textPrimary }]}>
                {inspectedBadge.title}
              </Text>
              <Text
                style={[
                  styles.detailTierTag,
                  {
                    color:
                      inspectedBadge.tier === 'platinum' && !isDark
                        ? theme.textSecondary
                        : BADGE_TIER_META[inspectedBadge.tier].accentColor,
                  },
                ]}
              >
                · {BADGE_TIER_META[inspectedBadge.tier].label}
              </Text>
            </View>
            <Text style={[styles.detailCondition, { color: theme.textMuted }]}>
              {inspectedBadge.conditionLabel}
            </Text>
            <Text style={[styles.detailDesc, { color: theme.textSecondary }]}>
              “{inspectedBadge.motivationalPhrase}”
            </Text>
          </View>
          {inspectedBadge.unlocked ? (
            <Pressable
              onPress={() => triggerBadgeReplay(inspectedBadge)}
              style={({ pressed }) => [
                styles.detailBadge,
                {
                  backgroundColor:
                    BADGE_TIER_META[inspectedBadge.tier].surfaceTint,
                  borderWidth: 1,
                  borderColor: BADGE_TIER_META[inspectedBadge.tier].borderColor,
                },
                pressed && { opacity: 0.8 },
              ]}
            >
              <Text
                style={[
                  styles.detailBadgeText,
                  {
                    color:
                      inspectedBadge.tier === 'platinum' && !isDark
                        ? theme.textPrimary
                        : BADGE_TIER_META[inspectedBadge.tier].accentColor,
                  },
                ]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                Ver animación
              </Text>
            </Pressable>
          ) : (
            <View
              style={[
                styles.detailBadge,
                { backgroundColor: theme.pillBg },
              ]}
            >
              <Text
                style={[
                  styles.detailBadgeText,
                  { color: theme.textPrimary },
                ]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {inspectedBadge.subtitleLabel}
              </Text>
            </View>
          )}
        </View>
      ) : null}
    </LiquidGlassCard>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 24,
  },
  content: {
    gap: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  headerTitleCol: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 17,
    ...typography.cardTitle,
  },
  subtitle: {
    fontSize: 12,
    marginTop: 1,
  },
  counterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    borderWidth: 1,
    flexShrink: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  counterText: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  tabsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  tabChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    borderWidth: 1,
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  tabChipText: {
    fontSize: 11,
    fontWeight: '600',
    flexShrink: 1,
    minWidth: 0,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  badgeTile: {
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.sm,
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  tierMiniPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.pill,
    borderWidth: 1,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  badgeTitle: {
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  unlockedTag: {
    fontSize: 10,
    fontWeight: '700',
  },
  miniProgressWrap: {
    width: '100%',
    alignItems: 'center',
    gap: 3,
  },
  miniProgressTrack: {
    width: '100%',
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  miniProgressFill: {
    height: '100%',
    borderRadius: 2,
  },
  progressMiniLabel: {
    fontSize: 10,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  expandBtn: {
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingVertical: 8,
    paddingHorizontal: 14,
    alignItems: 'center',
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  expandBtnText: {
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 1,
    minWidth: 0,
  },
  detailStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
  },
  detailTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  detailTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 4,
  },
  detailTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  detailTierTag: {
    fontSize: 11,
    fontWeight: '700',
  },
  detailCondition: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  detailDesc: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  detailBadge: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radii.pill,
    flexShrink: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  detailBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
    minWidth: 0,
  },
});

export default HabitBadgesPanel;
