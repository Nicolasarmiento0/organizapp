import React from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import type { MonthlyReportRecord, WorkBlockType } from '@organiza/shared/schema';
import {
  formatMonthKeyLongEs,
  formatMonthKeyShortEs,
  formatShortDateKeyEs,
  type MonthlyReportDetails,
} from '@organiza/shared/monthlyReports';
import {
  Bell,
  Briefcase,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flag,
  Flame,
  GraduationCap,
  PieChart,
  X,
} from '../../components/icons';
import { LiquidGlassCard } from '../../components/glass/LiquidGlassCard';
import { MacIconBadge } from '../../components/glass/MacIconBadge';
import { radii, spacing, typography } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import {
  webModalBackdropSafeStyle,
  webVerticalScrollStyle,
} from '../../utils/webSafeArea';

export interface MonthlyReportDetailModalProps {
  visible: boolean;
  reports: MonthlyReportRecord[];
  selectedReport: MonthlyReportRecord | null;
  selectedDetails: MonthlyReportDetails;
  canGoPrev: boolean;
  canGoNext: boolean;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onSelectMonth: (monthKey: string) => void;
  onClose: () => void;
}

function webPointer(): ViewStyle | undefined {
  return Platform.OS === 'web'
    ? ({ cursor: 'pointer', userSelect: 'none' } as unknown as ViewStyle)
    : undefined;
}

function getEventTypeLabel(blockType: WorkBlockType): string {
  if (blockType === 'meeting') return 'Reunión';
  if (blockType === 'deep_work') return 'Deep Work';
  return 'Evento';
}

export const MonthlyReportDetailModal: React.FC<
  MonthlyReportDetailModalProps
> = ({
  visible,
  reports,
  selectedReport,
  selectedDetails,
  canGoPrev,
  canGoNext,
  onPrevMonth,
  onNextMonth,
  onSelectMonth,
  onClose,
}) => {
  const { theme, isDark } = useTheme();
  const { height: windowHeight } = useWindowDimensions();
  const sheetMaxHeight = Math.max(420, Math.round(windowHeight * 0.86));
  const scrollMaxHeight = Math.max(
    240,
    sheetMaxHeight - (reports.length > 1 ? 156 : 112)
  );

  if (!selectedReport) {
    return null;
  }

  const holidayAccent = isDark ? '#F59E0B' : '#B45309';
  const holidayBg = isDark
    ? 'rgba(245, 158, 11, 0.14)'
    : 'rgba(217, 119, 6, 0.10)';
  const holidayBorder = isDark
    ? 'rgba(245, 158, 11, 0.34)'
    : 'rgba(217, 119, 6, 0.28)';

  const remindersPct =
    selectedReport.remindersTotal > 0
      ? Math.round(
          (selectedReport.remindersCompleted / selectedReport.remindersTotal) *
            100
        )
      : 0;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.backdrop,
          {
            backgroundColor: isDark
              ? 'rgba(5, 7, 10, 0.76)'
              : 'rgba(15, 17, 21, 0.36)',
          },
          webModalBackdropSafeStyle,
        ]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View style={[styles.sheetContainer, { maxHeight: sheetMaxHeight }]}>
          <LiquidGlassCard
            variant="solid"
            style={[styles.sheetCard, { maxHeight: sheetMaxHeight }]}
            contentStyle={styles.sheetContent}
          >
            {/* Header */}
            <View style={styles.headerRow}>
              <View style={styles.titleWithBadge}>
                <MacIconBadge
                  icon={PieChart}
                  module="dashboard"
                  containerSize={38}
                  size={19}
                />
                <View style={styles.titleCol}>
                  <Text style={[styles.title, { color: theme.textPrimary }]}>
                    {formatMonthKeyLongEs(selectedReport.monthKey)}
                  </Text>
                  <Text
                    style={[styles.subtitle, { color: theme.textSecondary }]}
                  >
                    Reporte Mensual · Corte{' '}
                    {formatShortDateKeyEs(selectedReport.cutoffDateKey)}
                  </Text>
                </View>
              </View>

              <Pressable
                onPress={onClose}
                hitSlop={8}
                style={[
                  styles.closeBtn,
                  {
                    backgroundColor: theme.pillBg,
                    borderColor: theme.glassBorder,
                  },
                  webPointer(),
                ]}
                accessibilityLabel="Cerrar reporte mensual"
              >
                <X size={16} color={theme.textPrimary} strokeWidth={2.2} />
              </Pressable>
            </View>

            {/* Navegación mes a mes */}
            {reports.length > 1 ? (
              <View style={styles.monthNavRow}>
                <Pressable
                  onPress={onPrevMonth}
                  disabled={!canGoPrev}
                  style={[
                    styles.navArrowBtn,
                    {
                      backgroundColor: theme.pillBg,
                      borderColor: theme.glassBorder,
                    },
                    !canGoPrev && styles.disabledBtn,
                    webPointer(),
                  ]}
                  accessibilityLabel="Mes anterior"
                >
                  <ChevronLeft
                    size={15}
                    color={canGoPrev ? theme.textPrimary : theme.textMuted}
                    strokeWidth={2.2}
                  />
                </Pressable>

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.monthPillsScroll}
                  style={styles.monthPillsWrap}
                >
                  {reports.map((rep) => {
                    const active = rep.monthKey === selectedReport.monthKey;
                    return (
                      <Pressable
                        key={rep.id}
                        onPress={() => onSelectMonth(rep.monthKey)}
                        style={[
                          styles.monthPill,
                          {
                            backgroundColor: active
                              ? theme.accentPrimary
                              : theme.pillBg,
                            borderColor: active
                              ? theme.accentPrimary
                              : theme.glassBorder,
                          },
                          webPointer(),
                        ]}
                      >
                        <Text
                          style={[
                            styles.monthPillText,
                            {
                              color: active
                                ? theme.accentPrimaryText
                                : theme.textSecondary,
                            },
                            active && { fontWeight: '700' },
                          ]}
                        >
                          {formatMonthKeyShortEs(rep.monthKey)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>

                <Pressable
                  onPress={onNextMonth}
                  disabled={!canGoNext}
                  style={[
                    styles.navArrowBtn,
                    {
                      backgroundColor: theme.pillBg,
                      borderColor: theme.glassBorder,
                    },
                    !canGoNext && styles.disabledBtn,
                    webPointer(),
                  ]}
                  accessibilityLabel="Mes siguiente"
                >
                  <ChevronRight
                    size={15}
                    color={canGoNext ? theme.textPrimary : theme.textMuted}
                    strokeWidth={2.2}
                  />
                </Pressable>
              </View>
            ) : null}

            {/* Contenido desplazable */}
            <ScrollView
              style={[
                styles.bodyScroll,
                { maxHeight: scrollMaxHeight },
                webVerticalScrollStyle,
              ]}
              contentContainerStyle={styles.bodyScrollContent}
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled
            >
              {/* Resumen Narrativo */}
              <View
                style={[
                  styles.narrativeCard,
                  {
                    backgroundColor: theme.cardElevated,
                    borderColor: theme.glassBorder,
                  },
                ]}
              >
                <Text
                  style={[styles.narrativeText, { color: theme.textPrimary }]}
                >
                  {selectedReport.summaryText}
                </Text>
              </View>

              {/* 1. Feriados Trabajados y Turnos */}
              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <Flag
                    size={15}
                    color={
                      selectedReport.workedHolidaysCount > 0
                        ? holidayAccent
                        : theme.textSecondary
                    }
                    strokeWidth={2.1}
                  />
                  <Text
                    style={[styles.sectionTitle, { color: theme.textPrimary }]}
                  >
                    Feriados y Turnos Laborales
                  </Text>
                </View>

                {selectedDetails.workedHolidays.length > 0 ? (
                  <View
                    style={[
                      styles.holidayHighlightBox,
                      {
                        backgroundColor: holidayBg,
                        borderColor: holidayBorder,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.holidayLeadText,
                        { color: holidayAccent },
                      ]}
                    >
                      {selectedReport.workedHolidaysCount === 1
                        ? 'Trabajaste 1 feriado este mes — recuérdalo:'
                        : `Trabajaste ${selectedReport.workedHolidaysCount} feriados este mes — recuérdalo:`}
                    </Text>

                    <View style={styles.listStack}>
                      {selectedDetails.workedHolidays.map((holiday) => (
                        <View
                          key={holiday.dateKey}
                          style={[
                            styles.holidayItemRow,
                            {
                              backgroundColor: theme.card,
                              borderColor: holidayBorder,
                            },
                          ]}
                        >
                          <View style={styles.holidayItemMain}>
                            <Text
                              style={[
                                styles.itemTitle,
                                { color: theme.textPrimary },
                              ]}
                            >
                              {formatShortDateKeyEs(holiday.dateKey)} ·{' '}
                              {holiday.name}
                            </Text>
                            <Text
                              style={[
                                styles.itemSub,
                                { color: theme.textSecondary },
                              ]}
                            >
                              {holiday.shiftTitle}
                              {holiday.irrenunciable
                                ? ' · Feriado irrenunciable'
                                : ''}
                            </Text>
                          </View>
                        </View>
                      ))}
                    </View>
                  </View>
                ) : (
                  <View
                    style={[
                      styles.infoCard,
                      {
                        backgroundColor: theme.cardElevated,
                        borderColor: theme.glassBorder,
                      },
                    ]}
                  >
                    <Text
                      style={[styles.itemSub, { color: theme.textSecondary }]}
                    >
                      No registraste turnos laborales en feriados este mes
                      {selectedDetails.totalHolidaysInMonth > 0
                        ? ` (${selectedDetails.totalHolidaysInMonth} feriado${selectedDetails.totalHolidaysInMonth === 1 ? '' : 's'} en el calendario).`
                        : '.'}
                    </Text>
                  </View>
                )}

                {selectedDetails.workShiftsCount > 0 ||
                selectedDetails.restDaysCount > 0 ? (
                  <View style={styles.inlineStatsRow}>
                    <View
                      style={[
                        styles.miniStatPill,
                        {
                          backgroundColor: theme.cardElevated,
                          borderColor: theme.glassBorder,
                        },
                      ]}
                    >
                      <Briefcase
                        size={13}
                        color={theme.textSecondary}
                        strokeWidth={2}
                      />
                      <Text
                        style={[
                          styles.miniStatText,
                          { color: theme.textPrimary },
                        ]}
                      >
                        {selectedDetails.workShiftsCount} turnos laborales
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.miniStatPill,
                        {
                          backgroundColor: theme.cardElevated,
                          borderColor: theme.glassBorder,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.miniStatText,
                          { color: theme.textSecondary },
                        ]}
                      >
                        {selectedDetails.restDaysCount} días libres
                      </Text>
                    </View>
                  </View>
                ) : null}
              </View>

              {/* 2. Eventos en Calendario */}
              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <Calendar
                    size={15}
                    color={theme.accentPrimaryLink}
                    strokeWidth={2.1}
                  />
                  <Text
                    style={[styles.sectionTitle, { color: theme.textPrimary }]}
                  >
                    Eventos ({selectedReport.eventsCount})
                  </Text>
                </View>

                {selectedDetails.eventHighlights.length > 0 ? (
                  <View style={styles.listStack}>
                    {selectedDetails.eventHighlights.map((ev, idx) => (
                      <View
                        key={`${ev.dateKey}-${ev.title}-${idx}`}
                        style={[
                          styles.itemRow,
                          {
                            backgroundColor: theme.cardElevated,
                            borderColor: theme.glassBorder,
                          },
                        ]}
                      >
                        <View style={styles.itemMain}>
                          <Text
                            style={[
                              styles.itemTitle,
                              { color: theme.textPrimary },
                            ]}
                            numberOfLines={1}
                          >
                            {ev.title}
                          </Text>
                          <Text
                            style={[
                              styles.itemSub,
                              { color: theme.textSecondary },
                            ]}
                          >
                            {ev.endDateKey
                              ? `${formatShortDateKeyEs(ev.dateKey)} → ${formatShortDateKeyEs(ev.endDateKey)}`
                              : formatShortDateKeyEs(ev.dateKey)}
                            {ev.occurrences > 1
                              ? ` · ${ev.occurrences} sesiones`
                              : ''}
                          </Text>
                        </View>
                        <View
                          style={[
                            styles.badgePill,
                            { backgroundColor: theme.pillBg },
                          ]}
                        >
                          <Text
                            style={[
                              styles.badgeText,
                              { color: theme.textSecondary },
                            ]}
                          >
                            {getEventTypeLabel(ev.blockType)}
                          </Text>
                        </View>
                      </View>
                    ))}
                  </View>
                ) : (
                  <View
                    style={[
                      styles.infoCard,
                      {
                        backgroundColor: theme.cardElevated,
                        borderColor: theme.glassBorder,
                      },
                    ]}
                  >
                    <Text
                      style={[styles.itemSub, { color: theme.textSecondary }]}
                    >
                      Sin eventos registrados en el calendario durante este mes.
                    </Text>
                  </View>
                )}
              </View>

              {/* 3. Hábitos */}
              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <Flame
                    size={15}
                    color={theme.accentPrimaryLink}
                    strokeWidth={2.1}
                  />
                  <Text
                    style={[styles.sectionTitle, { color: theme.textPrimary }]}
                  >
                    Hábitos ({selectedReport.habitsCompletionPercent}%)
                  </Text>
                </View>

                <View
                  style={[
                    styles.infoCard,
                    {
                      backgroundColor: theme.cardElevated,
                      borderColor: theme.glassBorder,
                      gap: spacing.sm,
                    },
                  ]}
                >
                  {selectedReport.habitsScheduledCount > 0 ? (
                    <>
                      <View style={styles.rowBetween}>
                        <Text
                          style={[
                            styles.itemTitle,
                            { color: theme.textPrimary },
                          ]}
                        >
                          {selectedReport.habitsCompletedCount} de{' '}
                          {selectedReport.habitsScheduledCount} hábitos
                          completados
                        </Text>
                        <Text
                          style={[
                            styles.itemSub,
                            { color: theme.textSecondary },
                          ]}
                        >
                          {selectedDetails.habitsPerfectDays} días perfectos
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.progressTrack,
                          { backgroundColor: theme.pillBg },
                        ]}
                      >
                        <View
                          style={[
                            styles.progressFill,
                            {
                              width: `${Math.max(4, selectedReport.habitsCompletionPercent)}%`,
                              backgroundColor:
                                selectedReport.habitsCompletionPercent >= 80
                                  ? theme.success
                                  : theme.accentPrimary,
                            },
                          ]}
                        />
                      </View>

                      {selectedDetails.habitBreakdown.length > 0 ? (
                        <View style={styles.breakdownList}>
                          {selectedDetails.habitBreakdown.map((hb) => (
                            <View key={hb.habitId} style={styles.breakdownRow}>
                              <Text
                                style={[
                                  styles.breakdownTitle,
                                  { color: theme.textPrimary },
                                ]}
                                numberOfLines={1}
                              >
                                {hb.title}
                              </Text>
                              <Text
                                style={[
                                  styles.breakdownStat,
                                  { color: theme.textSecondary },
                                ]}
                              >
                                {hb.completed}/{hb.scheduled} · {hb.percent}%
                              </Text>
                            </View>
                          ))}
                        </View>
                      ) : null}
                    </>
                  ) : (
                    <Text
                      style={[styles.itemSub, { color: theme.textSecondary }]}
                    >
                      Sin hábitos programados durante este mes.
                    </Text>
                  )}
                </View>
              </View>

              {/* 4. Evaluaciones */}
              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <GraduationCap
                    size={15}
                    color={theme.accentPrimaryLink}
                    strokeWidth={2.1}
                  />
                  <Text
                    style={[styles.sectionTitle, { color: theme.textPrimary }]}
                  >
                    Evaluaciones ({selectedReport.evaluationsCompleted}/
                    {selectedReport.evaluationsTotal})
                  </Text>
                </View>

                {selectedDetails.evaluations.length > 0 ? (
                  <View style={styles.listStack}>
                    {selectedDetails.evaluations.map((ev, idx) => {
                      const done = ev.status === 'completed';
                      return (
                        <View
                          key={`${ev.endDate}-${ev.title}-${idx}`}
                          style={[
                            styles.itemRow,
                            {
                              backgroundColor: theme.cardElevated,
                              borderColor: theme.glassBorder,
                            },
                          ]}
                        >
                          <View style={styles.itemMain}>
                            <Text
                              style={[
                                styles.itemTitle,
                                { color: theme.textPrimary },
                              ]}
                              numberOfLines={1}
                            >
                              {ev.title}
                            </Text>
                            <Text
                              style={[
                                styles.itemSub,
                                { color: theme.textSecondary },
                              ]}
                              numberOfLines={1}
                            >
                              {ev.courseName} · Cierre{' '}
                              {formatShortDateKeyEs(ev.endDate)}
                            </Text>
                          </View>
                          <View
                            style={[
                              styles.badgePill,
                              {
                                backgroundColor: done
                                  ? theme.successSoft
                                  : theme.pillBg,
                              },
                            ]}
                          >
                            {done ? (
                              <CheckCircle2
                                size={11}
                                color={theme.success}
                                strokeWidth={2.2}
                              />
                            ) : null}
                            <Text
                              style={[
                                styles.badgeText,
                                {
                                  color: done
                                    ? theme.success
                                    : theme.textSecondary,
                                },
                              ]}
                            >
                              {done
                                ? 'Realizada'
                                : ev.status === 'in_progress'
                                  ? 'En proceso'
                                  : 'Pendiente'}
                            </Text>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                ) : (
                  <View
                    style={[
                      styles.infoCard,
                      {
                        backgroundColor: theme.cardElevated,
                        borderColor: theme.glassBorder,
                      },
                    ]}
                  >
                    <Text
                      style={[styles.itemSub, { color: theme.textSecondary }]}
                    >
                      No hubo evaluaciones con cierre en este mes.
                    </Text>
                  </View>
                )}
              </View>

              {/* 5. Recordatorios */}
              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <Bell
                    size={15}
                    color={theme.accentPrimaryLink}
                    strokeWidth={2.1}
                  />
                  <Text
                    style={[styles.sectionTitle, { color: theme.textPrimary }]}
                  >
                    Recordatorios ({selectedReport.remindersCompleted}/
                    {selectedReport.remindersTotal})
                  </Text>
                </View>

                <View
                  style={[
                    styles.infoCard,
                    {
                      backgroundColor: theme.cardElevated,
                      borderColor: theme.glassBorder,
                      gap: spacing.sm,
                    },
                  ]}
                >
                  {selectedReport.remindersTotal > 0 ? (
                    <>
                      <View style={styles.rowBetween}>
                        <Text
                          style={[
                            styles.itemTitle,
                            { color: theme.textPrimary },
                          ]}
                        >
                          {selectedReport.remindersCompleted} completados ·{' '}
                          {selectedReport.remindersTotal -
                            selectedReport.remindersCompleted}{' '}
                          pendientes
                        </Text>
                        <Text
                          style={[
                            styles.itemSub,
                            {
                              color:
                                remindersPct >= 100
                                  ? theme.success
                                  : theme.textSecondary,
                              fontWeight: '700',
                            },
                          ]}
                        >
                          {remindersPct}%
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.progressTrack,
                          { backgroundColor: theme.pillBg },
                        ]}
                      >
                        <View
                          style={[
                            styles.progressFill,
                            {
                              width: `${Math.max(4, remindersPct)}%`,
                              backgroundColor:
                                remindersPct >= 100
                                  ? theme.success
                                  : theme.accentPrimary,
                            },
                          ]}
                        />
                      </View>
                    </>
                  ) : (
                    <Text
                      style={[styles.itemSub, { color: theme.textSecondary }]}
                    >
                      No se registraron recordatorios durante este mes.
                    </Text>
                  )}
                </View>
              </View>
            </ScrollView>
          </LiquidGlassCard>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  sheetContainer: {
    width: '100%',
    maxWidth: 620,
  },
  sheetCard: {
    borderRadius: 24,
    width: '100%',
  },
  sheetContent: {
    gap: spacing.md,
    maxHeight: '100%',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  titleWithBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
    minWidth: 0,
  },
  titleCol: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 19,
    ...typography.heading2,
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  monthNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  navArrowBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  disabledBtn: {
    opacity: 0.4,
  },
  monthPillsWrap: {
    flex: 1,
  },
  monthPillsScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  monthPill: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  monthPillText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  bodyScroll: {
    flexGrow: 0,
  },
  bodyScrollContent: {
    gap: spacing.lg,
    paddingBottom: spacing.sm,
  },
  narrativeCard: {
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
  },
  narrativeText: {
    fontSize: 14,
    lineHeight: 21,
    ...typography.bodyMedium,
  },
  section: {
    gap: spacing.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  sectionTitle: {
    fontSize: 14.5,
    ...typography.heading3,
  },
  holidayHighlightBox: {
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.sm,
  },
  holidayLeadText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  holidayItemRow: {
    borderRadius: radii.squircle,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
  },
  holidayItemMain: {
    gap: 2,
  },
  inlineStatsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  miniStatPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  miniStatText: {
    fontSize: 12,
    fontWeight: '600',
  },
  listStack: {
    gap: 7,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    borderRadius: radii.squircle,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  itemMain: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  itemTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  itemSub: {
    fontSize: 11.5,
    ...typography.caption,
  },
  badgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.pill,
    flexShrink: 0,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  infoCard: {
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
  },
  rowBetween: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  progressTrack: {
    height: 7,
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radii.pill,
  },
  breakdownList: {
    gap: 6,
    paddingTop: 4,
  },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  breakdownTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 12.5,
    fontWeight: '500',
  },
  breakdownStat: {
    fontSize: 11.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
});

export default MonthlyReportDetailModal;
