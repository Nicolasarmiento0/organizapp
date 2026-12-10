import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type {
  UniversityEvaluationRecord,
  UniversityEvaluationStatus,
} from '@organiza/shared/schema';
import { Bell, Calendar, Check } from '../../components/icons';
import { iconMetrics, radii, shadows, spacing } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import {
  formatEvaluationRangeNotion,
  getEvaluationTemporalInfo,
  resolveStatusVisuals,
} from './universityUtils';

export interface UniversityEvaluationCardProps {
  evaluation: UniversityEvaluationRecord;
  todayKey: string;
  onPressCard: (evaluation: UniversityEvaluationRecord) => void;
  onCycleStatus: (evaluationId: string) => void;
  onQuickComplete: (evaluationId: string) => void;
  onSetStatus?: (evaluationId: string, status: UniversityEvaluationStatus) => void;
}

export const UniversityEvaluationCard: React.FC<
  UniversityEvaluationCardProps
> = ({
  evaluation,
  todayKey,
  onPressCard,
  onCycleStatus,
  onQuickComplete,
}) => {
  const { theme, isDark } = useTheme();
  const statusVis = resolveStatusVisuals(evaluation.status, isDark);
  const temporal = getEvaluationTemporalInfo(evaluation, todayKey);
  const isCompleted = evaluation.status === 'completed';

  const dateColor =
    temporal.dateTone === 'danger'
      ? theme.danger
      : temporal.dateTone === 'coral'
        ? theme.accentPrimaryLink
        : theme.textMuted;

  return (
    <Pressable
      onPress={() => onPressCard(evaluation)}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: theme.card,
          borderColor:
            temporal.kind === 'active_today' && !isCompleted
              ? theme.accentPrimaryBorder
              : theme.glassBorder,
        },
        !isDark && shadows.subtle,
        pressed && styles.cardPressed,
      ]}
    >
      {/* Fila 1: Icono de calendario + Título estilo Notion */}
      <View style={styles.titleRow}>
        <View style={styles.titleIconWrap}>
          <Calendar
            size={14}
            color={theme.textSecondary}
            strokeWidth={iconMetrics.strokeWidth}
          />
        </View>
        <Text
          style={[
            styles.titleText,
            { color: theme.textPrimary },
            isCompleted && styles.titleCompleted,
          ]}
          numberOfLines={2}
        >
          {evaluation.title}
        </Text>
      </View>

      {/* Fila 2: Pill interactivo de estado (Pendiente / En proceso / Completado) + Check rápido */}
      <View style={styles.statusRow}>
        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            onCycleStatus(evaluation.id);
          }}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel={`Cambiar estado de ${evaluation.title}, actualmente ${statusVis.label}`}
          style={({ pressed }) => [
            styles.statusPill,
            { backgroundColor: statusVis.bg },
            pressed && { opacity: 0.78 },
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
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {statusVis.label}
          </Text>
        </Pressable>

        {!isCompleted ? (
          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              onQuickComplete(evaluation.id);
            }}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`Marcar ${evaluation.title} como completada`}
            style={({ pressed }) => [
              styles.quickCheckBtn,
              {
                backgroundColor: theme.pillBg,
                borderColor: theme.glassBorder,
              },
              pressed && {
                backgroundColor: theme.successSoft,
                opacity: 0.85,
              },
            ]}
          >
            <Check size={12} color={theme.success} strokeWidth={2.5} />
          </Pressable>
        ) : null}
      </View>

      {/* Fila 3: Rango de fechas estilo Notion + icono de alarma */}
      <View style={styles.dateRow}>
        <Text style={[styles.dateText, { color: dateColor }]}>
          {formatEvaluationRangeNotion(
            evaluation.startDate,
            evaluation.endDate,
            false
          )}
        </Text>
        {evaluation.reminderEnabled ? (
          <View style={styles.alarmInline}>
            <Bell
              size={11}
              color={isCompleted ? theme.textMuted : dateColor}
              strokeWidth={2}
            />
          </View>
        ) : null}
      </View>

      {/* Fila 4: Indicador sutil de aviso diario activo y días restantes (solo si no está completado) */}
      {!isCompleted ? (
        <View style={styles.metaFooterRow}>
          <Text
            style={[
              styles.temporalBadge,
              {
                color:
                  temporal.kind === 'overdue' || temporal.isLastDay
                    ? theme.danger
                    : temporal.kind === 'active_today'
                      ? theme.accentPrimaryLink
                      : theme.textMuted,
              },
            ]}
          >
            {temporal.badgeLabel}
          </Text>
          {evaluation.reminderEnabled ? (
            <Text style={[styles.dailyClockText, { color: theme.textMuted }]}>
              · {evaluation.reminderTime || '09:00'} diario
            </Text>
          ) : (
            <Text style={[styles.dailyClockText, { color: theme.textMuted }]}>
              · Sin aviso
            </Text>
          )}
        </View>
      ) : null}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 11,
    gap: 8,
  },
  cardPressed: {
    opacity: 0.92,
    transform: [{ scale: 0.99 }],
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
  },
  titleIconWrap: {
    marginTop: 2,
    flexShrink: 0,
  },
  titleText: {
    flex: 1,
    minWidth: 0,
    fontSize: 13.5,
    fontWeight: '600',
    lineHeight: 18,
  },
  titleCompleted: {
    opacity: 0.85,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radii.pill,
    flexShrink: 1,
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  statusDot: {
    width: 6.5,
    height: 6.5,
    borderRadius: 4,
    flexShrink: 0,
  },
  statusText: {
    fontSize: 11.5,
    fontWeight: '600',
    flexShrink: 1,
    minWidth: 0,
  },
  quickCheckBtn: {
    width: 24,
    height: 24,
    borderRadius: radii.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
  },
  dateText: {
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: '500',
    flexShrink: 1,
    minWidth: 0,
  },
  alarmInline: {
    marginLeft: 1,
    marginTop: 1,
  },
  metaFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: -2,
  },
  temporalBadge: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  dailyClockText: {
    fontSize: 10.5,
    fontVariant: ['tabular-nums'],
  },
});

export default UniversityEvaluationCard;
