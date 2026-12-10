import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import type {
  UniversityCourseRecord,
  UniversityEvaluationRecord,
} from '@organiza/shared/schema';
import {
  Calendar,
  Folder,
  GraduationCap,
  LayoutGrid,
  Plus,
  RotateCcw,
  Sparkles,
} from '../../components/icons';
import { LiquidGlassCard } from '../../components/glass/LiquidGlassCard';
import { iconMetrics, radii, spacing, typography } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import {
  resolveCoursePalette,
  type UniversityCourseSummary,
  type UniversityViewMode,
} from './universityUtils';
import type { UniversityStats } from './useUniversityManager';
import { UniversityCourseColumn } from './UniversityCourseColumn';

export interface UniversityBoardViewProps {
  todayKey: string;
  viewMode: UniversityViewMode;
  onChangeViewMode: (mode: UniversityViewMode) => void;
  courseSummaries: UniversityCourseSummary[];
  archivedCourses: UniversityCourseRecord[];
  stats: UniversityStats;
  onPressNewCourse: () => void;
  onPressEditCourse: (course: UniversityCourseRecord) => void;
  onRestoreArchivedCourse: (courseId: string) => void;
  onPressNewEvaluation: (defaultCourseId?: string | null) => void;
  onPressEditEvaluation: (evaluation: UniversityEvaluationRecord) => void;
  onCycleEvaluationStatus: (evaluationId: string) => void;
  onQuickCompleteEvaluation: (evaluationId: string) => void;
  onSeedStarterCourses: () => void;
  renderCalendarView?: () => React.ReactNode;
  headerToolbarExtra?: React.ReactNode;
}

export const UniversityBoardView: React.FC<UniversityBoardViewProps> = ({
  todayKey,
  viewMode,
  onChangeViewMode,
  courseSummaries,
  archivedCourses,
  stats,
  onPressNewCourse,
  onPressEditCourse,
  onRestoreArchivedCourse,
  onPressNewEvaluation,
  onPressEditEvaluation,
  onCycleEvaluationStatus,
  onQuickCompleteEvaluation,
  onSeedStarterCourses,
  renderCalendarView,
  headerToolbarExtra,
}) => {
  const { theme, isDark } = useTheme();
  const { width } = useWindowDimensions();
  const [showArchived, setShowArchived] = useState(false);

  const columnWidth = useMemo(() => {
    if (width >= 1220) return 268;
    if (width >= 900) return 260;
    if (width >= 600) return 272;
    return Math.min(296, Math.max(258, width - 56));
  }, [width]);

  const activePendingTotal = stats.pendingCount + stats.inProgressCount;

  return (
    <View style={styles.root}>
      {/* Cabecera estilo Notion: título + tabs "Calendario | Por Ramo" + botón "+ Nuevo" */}
      <View style={styles.notionHeader}>
        <View style={styles.titleBlock}>
          <View
            style={[
              styles.academicBadge,
              {
                backgroundColor: isDark
                  ? 'rgba(217, 155, 38, 0.16)'
                  : 'rgba(217, 155, 38, 0.14)',
              },
            ]}
          >
            <GraduationCap
              size={18}
              color={isDark ? '#F5D38A' : '#B45309'}
              strokeWidth={iconMetrics.strokeWidth}
            />
          </View>
          <View style={styles.titleTexts}>
            <Text style={[styles.boardTitle, { color: theme.textPrimary }]}>
              Calendario Académico
            </Text>
            <Text style={[styles.boardSubtitle, { color: theme.textSecondary }]}>
              {stats.activeCourseCount === 0
                ? 'Organiza tus ramos y recibe avisos diarios a las 09:00 AM'
                : `${stats.activeCourseCount} ramos · ${activePendingTotal} pendientes${stats.activeTodayCount > 0 ? ` · ${stats.activeTodayCount} en fecha hoy` : ''} · aviso 09:00`}
            </Text>
          </View>
        </View>

        <View style={styles.controlsRow}>
          {/* Tabs estilo Notion: Calendario | Por Ramo */}
          <View
            style={[
              styles.viewTabsPill,
              {
                backgroundColor: theme.pillBg,
                borderColor: theme.glassBorder,
              },
            ]}
          >
            <Pressable
              onPress={() => onChangeViewMode('calendar')}
              style={[
                styles.viewTabBtn,
                viewMode === 'calendar' && {
                  backgroundColor: theme.card,
                  borderColor: theme.glassBorder,
                },
              ]}
            >
              <Calendar
                size={13}
                color={
                  viewMode === 'calendar'
                    ? theme.textPrimary
                    : theme.textSecondary
                }
                strokeWidth={2}
              />
              <Text
                style={[
                  styles.viewTabText,
                  {
                    color:
                      viewMode === 'calendar'
                        ? theme.textPrimary
                        : theme.textSecondary,
                  },
                ]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                Calendario
              </Text>
            </Pressable>

            <Pressable
              onPress={() => onChangeViewMode('board')}
              style={[
                styles.viewTabBtn,
                viewMode === 'board' && {
                  backgroundColor: theme.card,
                  borderColor: theme.glassBorder,
                },
              ]}
            >
              <LayoutGrid
                size={13}
                color={
                  viewMode === 'board'
                    ? theme.textPrimary
                    : theme.textSecondary
                }
                strokeWidth={2}
              />
              <Text
                style={[
                  styles.viewTabText,
                  {
                    color:
                      viewMode === 'board'
                        ? theme.textPrimary
                        : theme.textSecondary,
                  },
                ]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                Por Ramo
              </Text>
            </Pressable>
          </View>

          <View style={styles.rightActions}>
            {archivedCourses.length > 0 ? (
              <Pressable
                onPress={() => setShowArchived((prev) => !prev)}
                style={[
                  styles.archivedPillBtn,
                  {
                    backgroundColor: showArchived
                      ? theme.accentPrimarySoft
                      : theme.card,
                    borderColor: showArchived
                      ? theme.accentPrimaryBorder
                      : theme.glassBorder,
                  },
                ]}
              >
                <Folder
                  size={13}
                  color={
                    showArchived
                      ? theme.accentPrimaryLink
                      : theme.textSecondary
                  }
                  strokeWidth={2}
                />
                <Text
                  style={[
                    styles.archivedPillText,
                    {
                      color: showArchived
                        ? theme.accentPrimaryLink
                        : theme.textSecondary,
                    },
                  ]}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                >
                  Archivados ({archivedCourses.length})
                </Text>
              </Pressable>
            ) : null}

            <Pressable
              onPress={() =>
                courseSummaries.length > 0
                  ? onPressNewEvaluation(courseSummaries[0]?.course.id ?? null)
                  : onPressNewCourse()
              }
              style={({ pressed }) => [
                styles.primaryNewBtn,
                { backgroundColor: theme.accentPrimary },
                pressed && { opacity: 0.88 },
              ]}
            >
              <Plus
                size={14}
                color={theme.accentPrimaryText}
                strokeWidth={2.3}
              />
              <Text
                style={[
                  styles.primaryNewText,
                  { color: theme.accentPrimaryText },
                ]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {courseSummaries.length > 0 ? 'Nueva evaluación' : 'Nuevo ramo'}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>

      {headerToolbarExtra}

      {/* Estado vacío con plantilla rápida de los 4 ramos (#7) o crear ramo desde cero */}
      {courseSummaries.length === 0 ? (
        <LiquidGlassCard style={styles.emptyBoardCard}>
          <GraduationCap
            size={32}
            color={theme.accentPrimaryLink}
            strokeWidth={iconMetrics.strokeWidth}
          />
          <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
            Tu tablero de Universidad está listo
          </Text>
          <Text style={[styles.emptySubtitle, { color: theme.textSecondary }]}>
            Crea tus ramos o carga los 4 ramos base editables para empezar a
            registrar tus evaluaciones con recordatorio diario a las 09:00 AM.
          </Text>

          <View style={styles.emptyActionsRow}>
            <Pressable
              onPress={onSeedStarterCourses}
              style={({ pressed }) => [
                styles.primaryNewBtn,
                { backgroundColor: theme.accentPrimary },
                pressed && { opacity: 0.88 },
              ]}
            >
              <Sparkles
                size={14}
                color={theme.accentPrimaryText}
                strokeWidth={2}
              />
              <Text
                style={[
                  styles.primaryNewText,
                  { color: theme.accentPrimaryText },
                ]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                Cargar 4 ramos base
              </Text>
            </Pressable>

            <Pressable
              onPress={onPressNewCourse}
              style={({ pressed }) => [
                styles.secondaryBtn,
                {
                  backgroundColor: theme.card,
                  borderColor: theme.glassBorder,
                },
                pressed && { opacity: 0.82 },
              ]}
            >
              <Plus size={14} color={theme.textPrimary} strokeWidth={2.2} />
              <Text
                style={[styles.secondaryBtnText, { color: theme.textPrimary }]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                Crear ramo manual
              </Text>
            </Pressable>
          </View>
        </LiquidGlassCard>
      ) : viewMode === 'calendar' && renderCalendarView ? (
        renderCalendarView()
      ) : (
        /* Vista Kanban "Por Ramo" estilo Notion */
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator
          contentContainerStyle={styles.boardColumnsRow}
        >
          {courseSummaries.map((summary) => (
            <UniversityCourseColumn
              key={summary.course.id}
              summary={summary}
              todayKey={todayKey}
              columnWidth={columnWidth}
              onPressAddEvaluation={(cId) => onPressNewEvaluation(cId)}
              onPressEditCourse={onPressEditCourse}
              onPressEvaluation={onPressEditEvaluation}
              onCycleEvaluationStatus={onCycleEvaluationStatus}
              onQuickCompleteEvaluation={onQuickCompleteEvaluation}
            />
          ))}

          {/* Columna "+ Nuevo grupo" igual que Notion */}
          <Pressable
            onPress={onPressNewCourse}
            style={({ pressed }) => [
              styles.addGroupColumn,
              {
                borderColor: theme.glassBorderStrong,
                backgroundColor: isDark
                  ? 'rgba(255, 255, 255, 0.03)'
                  : 'rgba(15, 17, 21, 0.025)',
              },
              pressed && { opacity: 0.78 },
            ]}
          >
            <Plus size={15} color={theme.textSecondary} strokeWidth={2.2} />
            <Text style={[styles.addGroupText, { color: theme.textSecondary }]}>
              Nuevo grupo
            </Text>
          </Pressable>
        </ScrollView>
      )}

      {/* Drawer de ramos archivados (#6) */}
      {showArchived && archivedCourses.length > 0 ? (
        <LiquidGlassCard style={styles.archivedCard}>
          <Text style={[styles.archivedTitle, { color: theme.textPrimary }]}>
            Ramos archivados (no envían notificaciones)
          </Text>
          <View style={styles.archivedList}>
            {archivedCourses.map((course) => {
              const pal = resolveCoursePalette(course.color, isDark);
              return (
                <View
                  key={course.id}
                  style={[
                    styles.archivedRow,
                    {
                      backgroundColor: theme.inputBg,
                      borderColor: theme.glassBorder,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.archivedBadge,
                      { backgroundColor: pal.pillBg },
                    ]}
                  >
                    <Text
                      style={[
                        styles.archivedBadgeText,
                        { color: pal.pillText },
                      ]}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                    >
                      {course.name}
                    </Text>
                  </View>

                  <Pressable
                    onPress={() => onRestoreArchivedCourse(course.id)}
                    style={({ pressed }) => [
                      styles.restoreBtn,
                      {
                        backgroundColor: theme.pillBg,
                        borderColor: theme.glassBorder,
                      },
                      pressed && { opacity: 0.8 },
                    ]}
                  >
                    <RotateCcw
                      size={12}
                      color={theme.textPrimary}
                      strokeWidth={2}
                    />
                    <Text
                      style={[
                        styles.restoreBtnText,
                        { color: theme.textPrimary },
                      ]}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                    >
                      Restaurar
                    </Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        </LiquidGlassCard>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    gap: spacing.md,
  },
  notionHeader: {
    gap: spacing.sm,
  },
  titleBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  academicBadge: {
    width: 34,
    height: 34,
    borderRadius: radii.squircle,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  titleTexts: {
    flex: 1,
    minWidth: 0,
  },
  boardTitle: {
    fontSize: 19,
    ...typography.heading3,
  },
  boardSubtitle: {
    fontSize: 12,
    marginTop: 1,
    ...typography.caption,
  },
  controlsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  viewTabsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.pill,
    borderWidth: 1,
    padding: 3,
    gap: 2,
    maxWidth: '100%',
  },
  viewTabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: 'transparent',
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  viewTabText: {
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 1,
    minWidth: 0,
  },
  rightActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.xs,
    maxWidth: '100%',
  },
  archivedPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: radii.pill,
    borderWidth: 1,
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  archivedPillText: {
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 1,
    minWidth: 0,
  },
  primaryNewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: radii.pill,
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  primaryNewText: {
    fontSize: 12.5,
    fontWeight: '700',
    flexShrink: 1,
    minWidth: 0,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: radii.pill,
    borderWidth: 1,
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  secondaryBtnText: {
    fontSize: 12.5,
    fontWeight: '600',
    flexShrink: 1,
    minWidth: 0,
  },
  emptyBoardCard: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xxl,
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: 'center',
    maxWidth: 460,
    lineHeight: 19,
  },
  emptyActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  boardColumnsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingBottom: 10,
  },
  addGroupColumn: {
    width: 170,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  addGroupText: {
    fontSize: 13,
    fontWeight: '600',
  },
  archivedCard: {
    gap: spacing.sm,
  },
  archivedTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  archivedList: {
    gap: spacing.xs,
  },
  archivedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  archivedBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 7,
    flexShrink: 1,
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  archivedBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    flexShrink: 1,
    minWidth: 0,
  },
  restoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
    flexShrink: 0,
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  restoreBtnText: {
    fontSize: 11.5,
    fontWeight: '600',
    flexShrink: 1,
    minWidth: 0,
  },
});

export default UniversityBoardView;
