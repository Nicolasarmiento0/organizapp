import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type {
  UniversityCourseRecord,
  UniversityEvaluationRecord,
} from '@organiza/shared/schema';
import { Pencil, Plus } from '../../components/icons';
import { radii, spacing } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import {
  resolveCoursePalette,
  type UniversityCourseSummary,
} from './universityUtils';
import { UniversityEvaluationCard } from './UniversityEvaluationCard';

export interface UniversityCourseColumnProps {
  summary: UniversityCourseSummary;
  todayKey: string;
  columnWidth: number;
  onPressAddEvaluation: (courseId: string) => void;
  onPressEditCourse: (course: UniversityCourseRecord) => void;
  onPressEvaluation: (evaluation: UniversityEvaluationRecord) => void;
  onCycleEvaluationStatus: (evaluationId: string) => void;
  onQuickCompleteEvaluation: (evaluationId: string) => void;
}

export const UniversityCourseColumn: React.FC<UniversityCourseColumnProps> = ({
  summary,
  todayKey,
  columnWidth,
  onPressAddEvaluation,
  onPressEditCourse,
  onPressEvaluation,
  onCycleEvaluationStatus,
  onQuickCompleteEvaluation,
}) => {
  const { theme, isDark } = useTheme();
  const palette = resolveCoursePalette(summary.course.color, isDark);

  return (
    <View
      style={[
        styles.column,
        {
          width: columnWidth,
          backgroundColor: palette.columnBg,
          borderColor: palette.columnBorder,
        },
      ]}
    >
      {/* Cabecera de la columna estilo Notion (Pill tintada + contador + editar) */}
      <View style={styles.columnHeader}>
        <Pressable
          onPress={() => onPressEditCourse(summary.course)}
          style={({ pressed }) => [
            styles.coursePill,
            { backgroundColor: palette.pillBg },
            pressed && { opacity: 0.82 },
          ]}
        >
          <Text
            style={[styles.courseName, { color: palette.pillText }]}
            numberOfLines={1}
          >
            {summary.course.name}
          </Text>
        </Pressable>

        <View style={styles.headerActions}>
          <Text
            style={[
              styles.progressCount,
              { color: palette.pillText, opacity: 0.78 },
            ]}
          >
            {summary.completedCount}/{summary.totalCount}
          </Text>
          <Pressable
            onPress={() => onPressEditCourse(summary.course)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`Editar ramo ${summary.course.name}`}
            style={({ pressed }) => [
              styles.editCourseBtn,
              { backgroundColor: palette.pillBg },
              pressed && { opacity: 0.72 },
            ]}
          >
            <Pencil size={12} color={palette.pillText} strokeWidth={2} />
          </Pressable>
        </View>
      </View>

      {/* Lista de tarjetas de evaluación */}
      <View style={styles.cardsStack}>
        {summary.evaluations.length === 0 ? (
          <View
            style={[
              styles.emptyColumnBox,
              {
                borderColor: palette.columnBorder,
                backgroundColor: isDark
                  ? 'rgba(255,255,255,0.02)'
                  : 'rgba(255,255,255,0.55)',
              },
            ]}
          >
            <Text style={[styles.emptyColumnText, { color: theme.textMuted }]}>
              Sin evaluaciones aún
            </Text>
          </View>
        ) : (
          summary.evaluations.map((ev) => (
            <UniversityEvaluationCard
              key={ev.id}
              evaluation={ev}
              todayKey={todayKey}
              onPressCard={onPressEvaluation}
              onCycleStatus={onCycleEvaluationStatus}
              onQuickComplete={onQuickCompleteEvaluation}
            />
          ))
        )}
      </View>

      {/* Botón inferior estilo Notion: "+ Nuevo/a item" */}
      <Pressable
        onPress={() => onPressAddEvaluation(summary.course.id)}
        style={({ pressed }) => [
          styles.addItemBtn,
          {
            borderColor: palette.columnBorder,
            backgroundColor: isDark
              ? 'rgba(255, 255, 255, 0.03)'
              : 'rgba(255, 255, 255, 0.55)',
          },
          pressed && { opacity: 0.75 },
        ]}
      >
        <Plus size={14} color={palette.pillText} strokeWidth={2.2} />
        <Text
          style={[styles.addItemText, { color: palette.pillText }]}
          numberOfLines={1}
          ellipsizeMode="tail"
        >
          Nuevo/a item
        </Text>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  column: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 10,
    gap: 10,
    alignSelf: 'flex-start',
  },
  columnHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
    paddingHorizontal: 2,
  },
  coursePill: {
    flexShrink: 1,
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  courseName: {
    fontSize: 12.5,
    fontWeight: '700',
    letterSpacing: 0.1,
    flexShrink: 1,
    minWidth: 0,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  progressCount: {
    fontSize: 11.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  editCourseBtn: {
    width: 24,
    height: 24,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  cardsStack: {
    gap: 8,
  },
  emptyColumnBox: {
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    paddingVertical: 18,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyColumnText: {
    fontSize: 12,
    fontWeight: '500',
  },
  addItemBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  addItemText: {
    fontSize: 12.5,
    fontWeight: '600',
    flexShrink: 1,
    minWidth: 0,
  },
});

export default UniversityCourseColumn;
