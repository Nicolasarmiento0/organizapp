import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  ArrowRight,
  Bell,
  Check,
  GraduationCap,
} from '../../components/icons';
import { LiquidGlassCard } from '../../components/glass/LiquidGlassCard';
import { iconMetrics, radii, spacing, typography } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import type { ActiveTodayEvaluationItem } from './useUniversityManager';
import {
  formatEvaluationRangeNotion,
  resolveCoursePalette,
  resolveStatusVisuals,
} from './universityUtils';

export interface UniversityActiveTodayCardProps {
  items: ActiveTodayEvaluationItem[];
  onCompleteEvaluation: (evaluationId: string) => void;
  onOpenUniversityTab: () => void;
}

/**
 * Sugerencia #4: Resumen discreto de evaluaciones universitarias vigentes hoy
 * dentro de la vista "Hoy" de Recordatorios, con botón 1-toque para marcar completada.
 */
export const UniversityActiveTodayCard: React.FC<
  UniversityActiveTodayCardProps
> = ({ items, onCompleteEvaluation, onOpenUniversityTab }) => {
  const { theme, isDark } = useTheme();

  if (items.length === 0) return null;

  return (
    <LiquidGlassCard
      variant="solid"
      noPadding
      style={[
        styles.container,
        { borderColor: theme.accentPrimaryBorder },
      ]}
      contentStyle={styles.content}
    >
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <View
            style={[
              styles.iconPill,
              { backgroundColor: theme.accentPrimarySoft },
            ]}
          >
            <GraduationCap
              size={15}
              color={theme.accentPrimaryLink}
              strokeWidth={iconMetrics.strokeWidth}
            />
          </View>
          <View style={styles.headerTextWrap}>
            <Text style={[styles.title, { color: theme.textPrimary }]}>
              Universidad · Activas hoy
            </Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              {items.length === 1
                ? '1 evaluación en fecha con aviso diario'
                : `${items.length} evaluaciones en fecha con aviso diario`}
            </Text>
          </View>
        </View>

        <Pressable
          onPress={onOpenUniversityTab}
          style={({ pressed }) => [
            styles.openLinkBtn,
            {
              backgroundColor: theme.pillBg,
              borderColor: theme.glassBorder,
            },
            pressed && { opacity: 0.78 },
          ]}
        >
          <Text style={[styles.openLinkText, { color: theme.textPrimary }]}>
            Tablero
          </Text>
          <ArrowRight size={13} color={theme.textSecondary} strokeWidth={2} />
        </Pressable>
      </View>

      <View style={styles.list}>
        {items.map(({ evaluation, course, isLastDay, badgeLabel }) => {
          const coursePalette = resolveCoursePalette(course.color, isDark);
          const statusVis = resolveStatusVisuals(evaluation.status, isDark);

          return (
            <View
              key={evaluation.id}
              style={[
                styles.row,
                {
                  backgroundColor: theme.cardElevated,
                  borderColor: isLastDay
                    ? theme.accentPrimaryBorder
                    : theme.glassBorder,
                },
              ]}
            >
              <View style={styles.rowMain}>
                <View style={styles.metaTopRow}>
                  <View
                    style={[
                      styles.coursePill,
                      { backgroundColor: coursePalette.pillBg },
                    ]}
                  >
                    <Text
                      style={[
                        styles.coursePillText,
                        { color: coursePalette.pillText },
                      ]}
                      numberOfLines={1}
                    >
                      {course.name}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.statusPill,
                      { backgroundColor: statusVis.bg },
                    ]}
                  >
                    <View
                      style={[
                        styles.statusDot,
                        { backgroundColor: statusVis.dotColor },
                      ]}
                    />
                    <Text
                      style={[styles.statusText, { color: statusVis.text }]}
                    >
                      {statusVis.label}
                    </Text>
                  </View>
                </View>

                <Text
                  style={[styles.evalTitle, { color: theme.textPrimary }]}
                  numberOfLines={1}
                >
                  {evaluation.title}
                </Text>

                <View style={styles.metaBottomRow}>
                  <Text
                    style={[
                      styles.dateRangeText,
                      {
                        color: isLastDay
                          ? theme.danger
                          : isDark
                            ? '#60A5FA'
                            : '#2563EB',
                      },
                    ]}
                  >
                    {formatEvaluationRangeNotion(
                      evaluation.startDate,
                      evaluation.endDate,
                      true
                    )}{' '}
                    · {badgeLabel}
                  </Text>
                  {evaluation.reminderEnabled ? (
                    <View style={styles.bellWrap}>
                      <Bell
                        size={11}
                        color={theme.textMuted}
                        strokeWidth={2}
                      />
                      <Text
                        style={[styles.bellText, { color: theme.textMuted }]}
                      >
                        {evaluation.reminderTime || '09:00'}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>

              <Pressable
                onPress={() => onCompleteEvaluation(evaluation.id)}
                accessibilityRole="button"
                accessibilityLabel={`Marcar ${evaluation.title} como completada`}
                style={({ pressed }) => [
                  styles.completeBtn,
                  {
                    backgroundColor: theme.successSoft,
                    borderColor: isDark
                      ? 'rgba(63, 185, 132, 0.32)'
                      : 'rgba(21, 128, 61, 0.22)',
                  },
                  pressed && { opacity: 0.75 },
                ]}
              >
                <Check size={14} color={theme.success} strokeWidth={2.4} />
                <Text style={[styles.completeBtnText, { color: theme.success }]}>
                  Listo
                </Text>
              </Pressable>
            </View>
          );
        })}
      </View>
    </LiquidGlassCard>
  );
};

const styles = StyleSheet.create({
  container: {
    borderRadius: 20,
    borderWidth: 1,
  },
  content: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
    minWidth: 0,
  },
  iconPill: {
    width: 30,
    height: 30,
    borderRadius: radii.squircle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 13.5,
    ...typography.cardTitle,
  },
  subtitle: {
    fontSize: 11,
    ...typography.caption,
  },
  openLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  openLinkText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  list: {
    gap: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  rowMain: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  metaTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  coursePill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    maxWidth: 170,
  },
  coursePillText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radii.pill,
  },
  statusDot: {
    width: 5.5,
    height: 5.5,
    borderRadius: 3,
  },
  statusText: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  evalTitle: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  metaBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  dateRangeText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  bellWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  bellText: {
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  completeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  completeBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
});

export default UniversityActiveTodayCard;
