import React, { useMemo, useState } from 'react';
import {
  Pressable,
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
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  Plus,
} from '../../components/icons';
import { LiquidGlassCard } from '../../components/glass/LiquidGlassCard';
import { iconMetrics, radii, spacing, typography } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import {
  formatEvaluationRangeNotion,
  formatLongDateEs,
  getEvaluationTemporalInfo,
  resolveCoursePalette,
  resolveStatusVisuals,
} from './universityUtils';

export interface UniversityCalendarViewProps {
  todayKey: string;
  courses: UniversityCourseRecord[];
  courseById: Map<string, UniversityCourseRecord>;
  evaluations: UniversityEvaluationRecord[];
  onPressEvaluation: (evaluation: UniversityEvaluationRecord) => void;
  onCycleEvaluationStatus: (evaluationId: string) => void;
  onQuickCompleteEvaluation: (evaluationId: string) => void;
  onPressAddForDate: (dateKey: string) => void;
}

const WEEKDAYS_ES = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'] as const;

const MONTHS_TITLE_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

interface CalendarDayCellData {
  dateKey: string;
  dayNumber: number;
  inCurrentMonth: boolean;
}

function buildMonthKey(year: number, monthIndex: number, day: number): string {
  const dt = new Date(year, monthIndex, day);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function buildMonthGrid(year: number, monthIndex: number): CalendarDayCellData[] {
  const firstDay = new Date(year, monthIndex, 1);
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  // Lunes = 0 .. Domingo = 6
  const startOffset = (firstDay.getDay() + 6) % 7;
  const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

  const cells: CalendarDayCellData[] = [];
  for (let i = 0; i < totalCells; i += 1) {
    const dayOffset = i - startOffset + 1;
    const dt = new Date(year, monthIndex, dayOffset);
    cells.push({
      dateKey: buildMonthKey(year, monthIndex, dayOffset),
      dayNumber: dt.getDate(),
      inCurrentMonth: dt.getMonth() === monthIndex && dt.getFullYear() === year,
    });
  }
  return cells;
}

export const UniversityCalendarView: React.FC<UniversityCalendarViewProps> = ({
  todayKey,
  courses,
  courseById,
  evaluations,
  onPressEvaluation,
  onCycleEvaluationStatus,
  onQuickCompleteEvaluation,
  onPressAddForDate,
}) => {
  const { theme, isDark } = useTheme();
  const { width } = useWindowDimensions();
  const isWide = width >= 760;

  const [todayYear, todayMonth] = useMemo(() => {
    const [yStr, mStr] = todayKey.split('-');
    return [Number(yStr) || new Date().getFullYear(), (Number(mStr) || 1) - 1];
  }, [todayKey]);

  const [viewYear, setViewYear] = useState(todayYear);
  const [viewMonth, setViewMonth] = useState(todayMonth);
  const [selectedDateKey, setSelectedDateKey] = useState(todayKey);

  const cells = useMemo(
    () => buildMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const monthFirstKey = cells[0]?.dateKey ?? todayKey;
  const monthLastKey = cells[cells.length - 1]?.dateKey ?? todayKey;

  // Evaluaciones que intersectan al menos 1 día visible en la grilla
  const visibleMonthEvaluations = useMemo(() => {
    return evaluations.filter((ev) => {
      const effectiveEnd = ev.endDate >= ev.startDate ? ev.endDate : ev.startDate;
      return ev.startDate <= monthLastKey && effectiveEnd >= monthFirstKey;
    });
  }, [evaluations, monthFirstKey, monthLastKey]);

  // Mapa dateKey -> evaluaciones vigentes ese día
  const evalsByDateKey = useMemo(() => {
    const map = new Map<string, UniversityEvaluationRecord[]>();
    for (const cell of cells) {
      const dayItems = visibleMonthEvaluations.filter((ev) => {
        const effectiveEnd =
          ev.endDate >= ev.startDate ? ev.endDate : ev.startDate;
        return cell.dateKey >= ev.startDate && cell.dateKey <= effectiveEnd;
      });
      if (dayItems.length > 0) {
        map.set(cell.dateKey, dayItems);
      }
    }
    return map;
  }, [cells, visibleMonthEvaluations]);

  const selectedDayEvaluations = useMemo(() => {
    return evaluations.filter((ev) => {
      const effectiveEnd = ev.endDate >= ev.startDate ? ev.endDate : ev.startDate;
      return selectedDateKey >= ev.startDate && selectedDateKey <= effectiveEnd;
    });
  }, [evaluations, selectedDateKey]);

  const monthActiveCount = useMemo(() => {
    const monthStart = buildMonthKey(viewYear, viewMonth, 1);
    const monthEnd = buildMonthKey(
      viewYear,
      viewMonth,
      new Date(viewYear, viewMonth + 1, 0).getDate()
    );
    return evaluations.filter((ev) => {
      const effectiveEnd = ev.endDate >= ev.startDate ? ev.endDate : ev.startDate;
      return ev.startDate <= monthEnd && effectiveEnd >= monthStart;
    }).length;
  }, [evaluations, viewYear, viewMonth]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    setViewYear(todayYear);
    setViewMonth(todayMonth);
    setSelectedDateKey(todayKey);
  };

  const weeks = useMemo(() => {
    const rows: CalendarDayCellData[][] = [];
    for (let i = 0; i < cells.length; i += 7) {
      rows.push(cells.slice(i, i + 7));
    }
    return rows;
  }, [cells]);

  return (
    <View style={styles.root}>
      {/* Tarjeta de calendario mensual */}
      <LiquidGlassCard variant="solid" noPadding style={styles.calendarCard}>
        {/* Barra de navegación del mes */}
        <View
          style={[
            styles.monthHeader,
            { borderBottomColor: theme.divider },
          ]}
        >
          <View style={styles.monthTitleWrap}>
            <Text style={[styles.monthTitle, { color: theme.textPrimary }]}>
              {MONTHS_TITLE_ES[viewMonth]} {viewYear}
            </Text>
            <Text style={[styles.monthMeta, { color: theme.textSecondary }]}>
              {monthActiveCount === 1
                ? '1 evaluación este mes'
                : `${monthActiveCount} evaluaciones este mes`}
            </Text>
          </View>

          <View style={styles.monthNavGroup}>
            <Pressable
              onPress={goToday}
              style={({ pressed }) => [
                styles.todayBtn,
                {
                  backgroundColor: theme.pillBg,
                  borderColor: theme.glassBorder,
                },
                pressed && { opacity: 0.78 },
              ]}
            >
              <Text style={[styles.todayBtnText, { color: theme.textPrimary }]}>
                Hoy
              </Text>
            </Pressable>

            <Pressable
              onPress={goPrevMonth}
              accessibilityRole="button"
              accessibilityLabel="Mes anterior"
              style={({ pressed }) => [
                styles.navIconBtn,
                {
                  backgroundColor: theme.pillBg,
                  borderColor: theme.glassBorder,
                },
                pressed && { opacity: 0.75 },
              ]}
            >
              <ChevronLeft
                size={15}
                color={theme.textPrimary}
                strokeWidth={2}
              />
            </Pressable>

            <Pressable
              onPress={goNextMonth}
              accessibilityRole="button"
              accessibilityLabel="Mes siguiente"
              style={({ pressed }) => [
                styles.navIconBtn,
                {
                  backgroundColor: theme.pillBg,
                  borderColor: theme.glassBorder,
                },
                pressed && { opacity: 0.75 },
              ]}
            >
              <ChevronRight
                size={15}
                color={theme.textPrimary}
                strokeWidth={2}
              />
            </Pressable>
          </View>
        </View>

        {/* Cabecera de días de la semana */}
        <View
          style={[
            styles.weekdayHeaderRow,
            { borderBottomColor: theme.divider },
          ]}
        >
          {WEEKDAYS_ES.map((dayLabel) => (
            <View key={dayLabel} style={styles.weekdayCell}>
              <Text
                style={[styles.weekdayText, { color: theme.textMuted }]}
              >
                {dayLabel}
              </Text>
            </View>
          ))}
        </View>

        {/* Filas de semanas */}
        {weeks.map((week, rowIdx) => (
          <View
            key={week[0]?.dateKey ?? rowIdx}
            style={[
              styles.weekRow,
              rowIdx < weeks.length - 1 && {
                borderBottomWidth: 1,
                borderBottomColor: theme.divider,
              },
            ]}
          >
            {week.map((cell, colIdx) => {
              const isToday = cell.dateKey === todayKey;
              const isSelected = cell.dateKey === selectedDateKey;
              const dayEvals = evalsByDateKey.get(cell.dateKey) ?? [];
              const maxChips = isWide ? 3 : 0;
              const overflowCount = Math.max(0, dayEvals.length - maxChips);

              return (
                <Pressable
                  key={cell.dateKey}
                  onPress={() => setSelectedDateKey(cell.dateKey)}
                  style={[
                    styles.dayCell,
                    isWide ? styles.dayCellWide : styles.dayCellCompact,
                    colIdx < 6 && {
                      borderRightWidth: 1,
                      borderRightColor: theme.divider,
                    },
                    !cell.inCurrentMonth && {
                      backgroundColor: isDark
                        ? 'rgba(255,255,255,0.015)'
                        : 'rgba(15,17,21,0.02)',
                    },
                    isSelected && {
                      backgroundColor: theme.accentPrimarySoft,
                    },
                  ]}
                >
                  <View style={styles.dayNumberRow}>
                    <View
                      style={[
                        styles.dayNumberBadge,
                        isToday && { backgroundColor: theme.accentPrimary },
                      ]}
                    >
                      <Text
                        style={[
                          styles.dayNumberText,
                          {
                            color: isToday
                              ? theme.accentPrimaryText
                              : cell.inCurrentMonth
                                ? theme.textPrimary
                                : theme.textMuted,
                          },
                        ]}
                      >
                        {cell.dayNumber}
                      </Text>
                    </View>
                  </View>

                  {isWide ? (
                    <View style={styles.dayChipsStack}>
                      {dayEvals.slice(0, maxChips).map((ev) => {
                        const course = courseById.get(ev.courseId);
                        const pal = resolveCoursePalette(
                          course?.color ?? 'sand',
                          isDark
                        );
                        const stVis = resolveStatusVisuals(ev.status, isDark);
                        return (
                          <Pressable
                            key={ev.id}
                            onPress={(e) => {
                              e.stopPropagation();
                              onPressEvaluation(ev);
                            }}
                            style={[
                              styles.evalChip,
                              {
                                backgroundColor: pal.pillBg,
                                opacity: ev.status === 'completed' ? 0.65 : 1,
                              },
                            ]}
                          >
                            <View
                              style={[
                                styles.evalChipDot,
                                { backgroundColor: stVis.dotColor },
                              ]}
                            />
                            <Text
                              style={[
                                styles.evalChipText,
                                { color: pal.pillText },
                              ]}
                              numberOfLines={1}
                            >
                              {ev.title}
                            </Text>
                          </Pressable>
                        );
                      })}
                      {overflowCount > 0 ? (
                        <Text
                          style={[
                            styles.overflowText,
                            { color: theme.textSecondary },
                          ]}
                        >
                          +{overflowCount} más
                        </Text>
                      ) : null}
                    </View>
                  ) : dayEvals.length > 0 ? (
                    <View style={styles.mobileDotsRow}>
                      {dayEvals.slice(0, 4).map((ev) => {
                        const course = courseById.get(ev.courseId);
                        const pal = resolveCoursePalette(
                          course?.color ?? 'sand',
                          isDark
                        );
                        return (
                          <View
                            key={ev.id}
                            style={[
                              styles.mobileDot,
                              {
                                backgroundColor: pal.swatch,
                                opacity: ev.status === 'completed' ? 0.45 : 1,
                              },
                            ]}
                          />
                        );
                      })}
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        ))}

        {/* Leyenda de ramos */}
        {courses.length > 0 ? (
          <View
            style={[
              styles.legendRow,
              { borderTopColor: theme.divider },
            ]}
          >
            {courses.map((course) => {
              const pal = resolveCoursePalette(course.color, isDark);
              return (
                <View
                  key={course.id}
                  style={[
                    styles.legendPill,
                    { backgroundColor: pal.pillBg },
                  ]}
                >
                  <View
                    style={[
                      styles.legendDot,
                      { backgroundColor: pal.swatch },
                    ]}
                  />
                  <Text
                    style={[styles.legendText, { color: pal.pillText }]}
                    numberOfLines={1}
                  >
                    {course.name}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : null}
      </LiquidGlassCard>

      {/* Panel de detalle del día seleccionado */}
      <LiquidGlassCard variant="solid" style={styles.dayDetailCard}>
        <View style={styles.dayDetailHeader}>
          <View style={styles.dayDetailTitleWrap}>
            <Text style={[styles.dayDetailTitle, { color: theme.textPrimary }]}>
              {selectedDateKey === todayKey
                ? `Hoy · ${formatLongDateEs(selectedDateKey)}`
                : formatLongDateEs(selectedDateKey)}
            </Text>
            <Text style={[styles.dayDetailSub, { color: theme.textSecondary }]}>
              {selectedDayEvaluations.length === 0
                ? 'Sin evaluaciones vigentes en esta fecha'
                : selectedDayEvaluations.length === 1
                  ? '1 evaluación vigente este día'
                  : `${selectedDayEvaluations.length} evaluaciones vigentes este día`}
            </Text>
          </View>

          <Pressable
            onPress={() => onPressAddForDate(selectedDateKey)}
            style={({ pressed }) => [
              styles.addForDayBtn,
              {
                backgroundColor: theme.accentPrimarySoft,
                borderColor: theme.accentPrimaryBorder,
              },
              pressed && { opacity: 0.8 },
            ]}
          >
            <Plus
              size={13}
              color={theme.accentPrimaryLink}
              strokeWidth={2.3}
            />
            <Text
              style={[
                styles.addForDayText,
                { color: theme.accentPrimaryLink },
              ]}
            >
              Agregar aquí
            </Text>
          </Pressable>
        </View>

        {selectedDayEvaluations.length > 0 ? (
          <View style={styles.dayDetailList}>
            {selectedDayEvaluations.map((ev) => {
              const course = courseById.get(ev.courseId);
              const pal = resolveCoursePalette(course?.color ?? 'sand', isDark);
              const stVis = resolveStatusVisuals(ev.status, isDark);
              const temporal = getEvaluationTemporalInfo(ev, todayKey);
              const isCompleted = ev.status === 'completed';

              return (
                <Pressable
                  key={ev.id}
                  onPress={() => onPressEvaluation(ev)}
                  style={({ pressed }) => [
                    styles.detailItemRow,
                    {
                      backgroundColor: theme.cardElevated,
                      borderColor: theme.glassBorder,
                    },
                    pressed && { opacity: 0.86 },
                  ]}
                >
                  <View style={styles.detailItemMain}>
                    <View style={styles.detailBadgesRow}>
                      <View
                        style={[
                          styles.detailCoursePill,
                          { backgroundColor: pal.pillBg },
                        ]}
                      >
                        <Text
                          style={[
                            styles.detailCourseText,
                            { color: pal.pillText },
                          ]}
                          numberOfLines={1}
                        >
                          {course?.name ?? 'Universidad'}
                        </Text>
                      </View>

                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          onCycleEvaluationStatus(ev.id);
                        }}
                        style={[
                          styles.detailStatusPill,
                          { backgroundColor: stVis.bg },
                        ]}
                      >
                        <View
                          style={[
                            styles.detailStatusDot,
                            { backgroundColor: stVis.dotColor },
                          ]}
                        />
                        <Text
                          style={[
                            styles.detailStatusText,
                            { color: stVis.text },
                          ]}
                        >
                          {stVis.label}
                        </Text>
                      </Pressable>
                    </View>

                    <Text
                      style={[
                        styles.detailEvalTitle,
                        { color: theme.textPrimary },
                      ]}
                    >
                      {ev.title}
                    </Text>

                    <View style={styles.detailMetaRow}>
                      <Text
                        style={[
                          styles.detailDateText,
                          {
                            color:
                              temporal.dateTone === 'red'
                                ? theme.danger
                                : temporal.dateTone === 'blue'
                                  ? isDark
                                    ? '#60A5FA'
                                    : '#2563EB'
                                  : theme.textMuted,
                          },
                        ]}
                      >
                        {formatEvaluationRangeNotion(
                          ev.startDate,
                          ev.endDate,
                          false
                        )}
                      </Text>
                      {!isCompleted && ev.reminderEnabled ? (
                        <View style={styles.detailBellWrap}>
                          <Bell
                            size={11}
                            color={theme.textMuted}
                            strokeWidth={iconMetrics.strokeWidth}
                          />
                          <Text
                            style={[
                              styles.detailBellText,
                              { color: theme.textMuted },
                            ]}
                          >
                            {ev.reminderTime || '09:00'} diario
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </View>

                  {!isCompleted ? (
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        onQuickCompleteEvaluation(ev.id);
                      }}
                      style={({ pressed }) => [
                        styles.detailCompleteBtn,
                        {
                          backgroundColor: theme.successSoft,
                          borderColor: isDark
                            ? 'rgba(63, 185, 132, 0.32)'
                            : 'rgba(21, 128, 61, 0.22)',
                        },
                        pressed && { opacity: 0.78 },
                      ]}
                    >
                      <Check
                        size={13}
                        color={theme.success}
                        strokeWidth={2.4}
                      />
                      <Text
                        style={[
                          styles.detailCompleteText,
                          { color: theme.success },
                        ]}
                      >
                        Listo
                      </Text>
                    </Pressable>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </LiquidGlassCard>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    gap: spacing.md,
  },
  calendarCard: {
    borderRadius: 18,
    overflow: 'hidden',
  },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  monthTitleWrap: {
    flex: 1,
    minWidth: 0,
  },
  monthTitle: {
    fontSize: 15.5,
    ...typography.cardTitle,
  },
  monthMeta: {
    fontSize: 11.5,
    ...typography.caption,
  },
  monthNavGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  todayBtn: {
    paddingHorizontal: 11,
    height: 30,
    borderRadius: radii.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  navIconBtn: {
    width: 30,
    height: 30,
    borderRadius: radii.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekdayHeaderRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    paddingVertical: 7,
  },
  weekdayCell: {
    flex: 1,
    alignItems: 'center',
  },
  weekdayText: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  weekRow: {
    flexDirection: 'row',
  },
  dayCell: {
    flex: 1,
    padding: 4,
    gap: 3,
  },
  dayCellWide: {
    minHeight: 88,
  },
  dayCellCompact: {
    minHeight: 52,
    alignItems: 'center',
  },
  dayNumberRow: {
    flexDirection: 'row',
    justifyContent: 'flex-start',
    alignItems: 'center',
  },
  dayNumberBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  dayNumberText: {
    fontSize: 11.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  dayChipsStack: {
    gap: 3,
    width: '100%',
  },
  evalChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 5,
  },
  evalChipDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    flexShrink: 0,
  },
  evalChipText: {
    fontSize: 10,
    fontWeight: '700',
    flex: 1,
  },
  overflowText: {
    fontSize: 10,
    fontWeight: '600',
    paddingHorizontal: 3,
  },
  mobileDotsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 3,
    marginTop: 2,
  },
  mobileDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  legendPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
  },
  legendDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  legendText: {
    fontSize: 11,
    fontWeight: '700',
    maxWidth: 150,
  },
  dayDetailCard: {
    gap: spacing.sm,
  },
  dayDetailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  dayDetailTitleWrap: {
    flex: 1,
    minWidth: 0,
  },
  dayDetailTitle: {
    fontSize: 14.5,
    ...typography.cardTitle,
  },
  dayDetailSub: {
    fontSize: 11.5,
    ...typography.caption,
  },
  addForDayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  addForDayText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  dayDetailList: {
    gap: spacing.xs,
  },
  detailItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  detailItemMain: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  detailBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  detailCoursePill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    maxWidth: 180,
  },
  detailCourseText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  detailStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: radii.pill,
  },
  detailStatusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  detailStatusText: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  detailEvalTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  detailMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  detailDateText: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  detailBellWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  detailBellText: {
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  detailCompleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  detailCompleteText: {
    fontSize: 12,
    fontWeight: '700',
  },
});

export default UniversityCalendarView;
