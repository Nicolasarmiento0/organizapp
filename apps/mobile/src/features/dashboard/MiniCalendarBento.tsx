import React, { useMemo } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import type {
  TaskRecord,
  UniversityCourseRecord,
  UniversityEvaluationRecord,
  WorkBlockRecord,
} from '@organiza/shared/schema';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Flag,
  GraduationCap,
} from '../../components/icons';
import { getChileHolidaysMapForRange } from '@organiza/shared/chileHolidays';
import {
  cleanShiftDisplayLabel,
  resolveEffectiveEndDateKey,
  resolveShiftInitial,
} from '@organiza/shared/shiftInitials';
import { formatExtraMinutesLabel } from '@organiza/shared/shiftTime';
import { radii, spacing, typography } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import { LiquidGlassCard } from '../../components/glass/LiquidGlassCard';
import { getTaskEffectiveDateKey } from '../reminders/reminderUtils';
import { UNIVERSITY_COURSE_COLORS } from '../university/universityUtils';
import {
  CALENDAR_COLORS,
  MONTH_SHORT_ES,
  hexWithAlpha,
  shiftDateKeyLocal,
} from '../calendar/calendarUtils';
import type { CalendarMonthRef } from './useDashboardData';

const WEEKDAY_HEADERS = [
  'lun',
  'mar',
  'mié',
  'jue',
  'vie',
  'sáb',
  'dom',
] as const;

const MONTH_NAMES = [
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

interface MonthCellItem {
  dateKey: string;
  dayNumber: number;
  monthIndex: number;
  inCurrentMonth: boolean;
}

interface PrimarySpanInfo {
  key: string;
  label: string;
  initial: string;
  color: string;
  kind: 'shift' | 'rest';
  hasExtra?: boolean;
}

interface WeekSpanSegment {
  key: string;
  label: string;
  initial: string;
  color: string;
  kind: 'shift' | 'rest' | 'event';
  lane: number;
  startCol: number;
  span: number;
  continuesLeft: boolean;
  continuesRight: boolean;
}

interface CellSecondaryItem {
  id: string;
  title: string;
  color: string;
  kind: 'block' | 'reminder' | 'university' | 'holiday';
  isDeadline?: boolean;
  isCompleted?: boolean;
  isIrrenunciable?: boolean;
  priorityRank: number;
}

function buildMonthGrid42(year: number, month: number): MonthCellItem[] {
  const firstDay = new Date(year, month, 1);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const gridStart = new Date(year, month, 1 - startOffset);

  const cells: MonthCellItem[] = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(gridStart);
    d.setDate(gridStart.getDate() + i);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    cells.push({
      dateKey: `${y}-${m}-${day}`,
      dayNumber: d.getDate(),
      monthIndex: d.getMonth(),
      inCurrentMonth: d.getMonth() === month && d.getFullYear() === year,
    });
  }
  return cells;
}

function resolvePrimarySpanForDate(
  blocksOnDate: WorkBlockRecord[]
): PrimarySpanInfo | null {
  const shifts = blocksOnDate.filter((b) => b.blockType === 'work_shift');
  if (shifts.length > 0) {
    const primary =
      shifts.find((s) => (s.shiftKind ?? 'regular') !== 'double_shift') ??
      shifts[0]!;
    const color = primary.color || CALENDAR_COLORS.shiftPurple;
    const baseLabel = cleanShiftDisplayLabel(primary.title, 'shift');
    const baseInitial = resolveShiftInitial(primary.title, 'shift');

    const totalExtraMins = shifts.reduce(
      (sum, s) => sum + Math.max(0, Math.trunc(s.extraMinutes ?? 0)),
      0
    );
    const hasDouble = shifts.some((s) => s.shiftKind === 'double_shift') || shifts.length > 1;
    const hasExtraShift = shifts.some((s) => s.shiftKind === 'extra_shift');
    const hasSwapped = shifts.some((s) => s.shiftKind === 'swapped');
    const hasExtra = totalExtraMins > 0 || hasExtraShift || hasDouble;

    if (hasDouble && shifts.length >= 2) {
      const second = shifts.find((s) => s.id !== primary.id)!;
      const secondInit = resolveShiftInitial(second.title, 'shift');
      const extraTag =
        totalExtraMins > 0 ? ` ${formatExtraMinutesLabel(totalExtraMins)}` : '';
      return {
        key: `double:${primary.dateKey}:${baseInitial}:${secondInit}:${totalExtraMins}`,
        label: `Doble${extraTag}`,
        initial: `${baseInitial}+${secondInit}`,
        color: CALENDAR_COLORS.coral,
        kind: 'shift',
        hasExtra: true,
      };
    }

    if (hasExtraShift) {
      const extraTag =
        totalExtraMins > 0 ? ` ${formatExtraMinutesLabel(totalExtraMins)}` : '';
      return {
        key: `extra:${primary.dateKey}:${baseLabel}:${totalExtraMins}`,
        label: `Extra · ${baseLabel}${extraTag}`,
        initial: `${baseInitial}+`,
        color: CALENDAR_COLORS.coral,
        kind: 'shift',
        hasExtra: true,
      };
    }

    if (totalExtraMins > 0) {
      const extraTag = formatExtraMinutesLabel(totalExtraMins);
      return {
        key: `ext:${primary.dateKey}:${baseLabel}:${totalExtraMins}`,
        label: `${baseLabel} ${extraTag}`,
        initial: `${baseInitial}+`,
        color,
        kind: 'shift',
        hasExtra: true,
      };
    }

    if (hasSwapped) {
      return {
        key: `swap:${primary.dateKey}:${baseLabel}:${color}`,
        label: `${baseLabel} · cambio`,
        initial: baseInitial,
        color,
        kind: 'shift',
        hasExtra: false,
      };
    }

    return {
      key: `shift:${baseLabel}:${color}`,
      label: baseLabel,
      initial: baseInitial,
      color,
      kind: 'shift',
      hasExtra: false,
    };
  }

  const rest = blocksOnDate.find((b) => b.blockType === 'break');
  if (rest) {
    const color = rest.color || CALENDAR_COLORS.habitEmerald;
    const label = cleanShiftDisplayLabel(rest.title, 'rest');
    const initial = resolveShiftInitial(rest.title, 'rest');
    return {
      key: `rest:${color}`,
      label,
      initial,
      color,
      kind: 'rest',
      hasExtra: false,
    };
  }

  return null;
}

function buildWeekSpanSegments(
  rowCells: MonthCellItem[],
  blocksByDate: Map<string, WorkBlockRecord[]>,
  multiDayEvents: Array<{
    id: string;
    title: string;
    color: string;
    startDate: string;
    endDate: string;
  }>
): { segments: WeekSpanSegment[]; laneCount: number } {
  const primaryPerCol = rowCells.map((cell) =>
    resolvePrimarySpanForDate(blocksByDate.get(cell.dateKey) ?? [])
  );

  const shiftSegments: WeekSpanSegment[] = [];
  let col = 0;

  while (col < 7) {
    const info = primaryPerCol[col];
    if (!info) {
      col += 1;
      continue;
    }

    let endCol = col;
    while (
      endCol + 1 < 7 &&
      primaryPerCol[endCol + 1]?.key === info.key
    ) {
      endCol += 1;
    }

    const prevKey = shiftDateKeyLocal(rowCells[col]!.dateKey, -1);
    const nextKey = shiftDateKeyLocal(rowCells[endCol]!.dateKey, 1);
    const prevInfo = resolvePrimarySpanForDate(blocksByDate.get(prevKey) ?? []);
    const nextInfo = resolvePrimarySpanForDate(blocksByDate.get(nextKey) ?? []);

    shiftSegments.push({
      key: `${info.key}:${rowCells[col]!.dateKey}`,
      label: info.label,
      initial: info.initial,
      color: info.color,
      kind: info.kind,
      lane: 0,
      startCol: col,
      span: endCol - col + 1,
      continuesLeft: prevInfo?.key === info.key,
      continuesRight: nextInfo?.key === info.key,
    });

    col = endCol + 1;
  }

  const rowFirstKey = rowCells[0]!.dateKey;
  const rowLastKey = rowCells[6]!.dateKey;
  const baseEventLane = shiftSegments.length > 0 ? 1 : 0;
  const maxEventLanes = 2;
  const laneOccupied: boolean[][] = Array.from({ length: maxEventLanes }, () =>
    Array<boolean>(7).fill(false)
  );
  const eventSegments: WeekSpanSegment[] = [];

  for (const ev of multiDayEvents) {
    if (ev.endDate < rowFirstKey || ev.startDate > rowLastKey) continue;

    let startCol = 0;
    while (startCol < 7 && rowCells[startCol]!.dateKey < ev.startDate) {
      startCol += 1;
    }
    let endCol = 6;
    while (endCol >= 0 && rowCells[endCol]!.dateKey > ev.endDate) {
      endCol -= 1;
    }
    if (startCol > endCol) continue;

    let assignedLane = -1;
    for (let l = 0; l < maxEventLanes; l += 1) {
      let free = true;
      for (let c = startCol; c <= endCol; c += 1) {
        if (laneOccupied[l]![c]) {
          free = false;
          break;
        }
      }
      if (free) {
        assignedLane = l;
        for (let c = startCol; c <= endCol; c += 1) {
          laneOccupied[l]![c] = true;
        }
        break;
      }
    }
    if (assignedLane < 0) continue;

    eventSegments.push({
      key: `md-${ev.id}-${rowFirstKey}`,
      label: ev.title,
      initial: '',
      color: ev.color,
      kind: 'event',
      lane: baseEventLane + assignedLane,
      startCol,
      span: endCol - startCol + 1,
      continuesLeft: ev.startDate < rowFirstKey,
      continuesRight: ev.endDate > rowLastKey,
    });
  }

  const segments = [...shiftSegments, ...eventSegments];
  const maxLane = segments.reduce((acc, s) => Math.max(acc, s.lane), -1);
  return {
    segments,
    laneCount: maxLane >= 0 ? maxLane + 1 : 0,
  };
}

function webCursor(): ViewStyle | undefined {
  return Platform.OS === 'web'
    ? ({ cursor: 'pointer', userSelect: 'none' } as unknown as ViewStyle)
    : undefined;
}

export interface MiniCalendarBentoProps {
  calendarMonth: CalendarMonthRef;
  selectedDateKey: string;
  todayKey: string;
  activeDaysInMonth?: Set<string>;
  allWorkBlocks?: WorkBlockRecord[];
  tasks?: TaskRecord[];
  universityCourses?: UniversityCourseRecord[];
  universityEvaluations?: UniversityEvaluationRecord[];
  onSelectDate: (dateKey: string) => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onGoToday: () => void;
  onOpenFullCalendar?: () => void;
  openFullCalendarLabel?: string;
  fillHeight?: boolean;
  style?: StyleProp<ViewStyle>;
}

export const MiniCalendarBento: React.FC<MiniCalendarBentoProps> = ({
  calendarMonth,
  selectedDateKey,
  todayKey,
  allWorkBlocks = [],
  tasks = [],
  universityCourses = [],
  universityEvaluations = [],
  onSelectDate,
  onPrevMonth,
  onNextMonth,
  onGoToday,
  onOpenFullCalendar,
  openFullCalendarLabel = 'Agenda',
  fillHeight = true,
  style,
}) => {
  const { theme, isDark } = useTheme();

  const cells = useMemo(
    () => buildMonthGrid42(calendarMonth.year, calendarMonth.month),
    [calendarMonth.year, calendarMonth.month]
  );

  const rows = useMemo(() => {
    const grouped: MonthCellItem[][] = [];
    for (let i = 0; i < cells.length; i += 7) {
      grouped.push(cells.slice(i, i + 7));
    }
    return grouped;
  }, [cells]);

  const { blocksByDate, multiDayEvents, holidaysByDate, secondaryByDate } =
    useMemo(() => {
      const bMap = new Map<string, WorkBlockRecord[]>();
      const secMap = new Map<string, CellSecondaryItem[]>();
      const linkedTaskKeys = new Set<string>();
      const mdEvents: Array<{
        id: string;
        title: string;
        color: string;
        startDate: string;
        endDate: string;
      }> = [];
      const gridFirstKey = cells[0]?.dateKey ?? '';
      const gridLastKey = cells[cells.length - 1]?.dateKey ?? '';
      const holidayMap = getChileHolidaysMapForRange(gridFirstKey, gridLastKey);

      const activeCourseMap = new Map<string, UniversityCourseRecord>();
      for (const course of universityCourses) {
        if (!course.deletedAt && !course.isArchived) {
          activeCourseMap.set(course.id, course);
        }
      }

      // Feriados oficiales de Chile
      for (const [hDateKey, holiday] of holidayMap.entries()) {
        const secList = secMap.get(hDateKey) ?? [];
        secList.push({
          id: `hol-${hDateKey}`,
          title: holiday.shortName,
          color: '#EF4444',
          kind: 'holiday',
          isIrrenunciable: holiday.irrenunciable,
          priorityRank: 5,
        });
        secMap.set(hDateKey, secList);
      }

      for (const blk of allWorkBlocks) {
        if (blk.deletedAt) continue;
        const effectiveEnd = resolveEffectiveEndDateKey(
          blk.dateKey,
          blk.endDateKey
        );
        const isMulti = effectiveEnd > blk.dateKey;

        if (blk.linkedTaskId) {
          linkedTaskKeys.add(`${blk.dateKey}:${blk.linkedTaskId}`);
        }

        if (blk.blockType === 'work_shift' || blk.blockType === 'break') {
          if (isMulti) {
            for (const cell of cells) {
              if (cell.dateKey < blk.dateKey || cell.dateKey > effectiveEnd) {
                continue;
              }
              const list = bMap.get(cell.dateKey);
              if (list) list.push(blk);
              else bMap.set(cell.dateKey, [blk]);
            }
          } else {
            const list = bMap.get(blk.dateKey);
            if (list) list.push(blk);
            else bMap.set(blk.dateKey, [blk]);
          }
          continue;
        }

        const blkColor =
          blk.color ||
          (blk.blockType === 'meeting' ? '#F59E0B' : CALENDAR_COLORS.coral);

        if (isMulti) {
          if (
            !gridFirstKey ||
            !gridLastKey ||
            (blk.dateKey <= gridLastKey && effectiveEnd >= gridFirstKey)
          ) {
            mdEvents.push({
              id: blk.id,
              title: blk.title,
              color: blkColor,
              startDate: blk.dateKey,
              endDate: effectiveEnd,
            });
          }
        } else {
          const list = bMap.get(blk.dateKey);
          if (list) list.push(blk);
          else bMap.set(blk.dateKey, [blk]);

          const secList = secMap.get(blk.dateKey) ?? [];
          secList.push({
            id: `blk-${blk.id}`,
            title: blk.title,
            color: blkColor,
            kind: 'block',
            priorityRank: 25,
          });
          secMap.set(blk.dateKey, secList);
        }
      }

      // Ordenar eventos multi-día: más largos primero, luego por fecha de inicio
      mdEvents.sort((a, b) => {
        if (a.startDate !== b.startDate) {
          return a.startDate.localeCompare(b.startDate);
        }
        return b.endDate.localeCompare(a.endDate);
      });

      // Evaluaciones universitarias proyectadas en todo su rango (destacando el día de cierre)
      for (const ev of universityEvaluations) {
        if (ev.deletedAt) continue;
        const course = activeCourseMap.get(ev.courseId);
        if (universityCourses.length > 0 && !course) continue;
        const effectiveEnd =
          ev.endDate >= ev.startDate ? ev.endDate : ev.startDate;
        if (
          gridFirstKey &&
          gridLastKey &&
          (ev.startDate > gridLastKey || effectiveEnd < gridFirstKey)
        ) {
          continue;
        }

        const courseColor =
          UNIVERSITY_COURSE_COLORS[course?.color ?? 'sand']?.swatch ??
          CALENDAR_COLORS.universityAmber;
        const isCompleted = ev.status === 'completed';

        for (const cell of cells) {
          if (cell.dateKey < ev.startDate || cell.dateKey > effectiveEnd) {
            continue;
          }
          const isDeadline = cell.dateKey === effectiveEnd && !isCompleted;
          const secList = secMap.get(cell.dateKey) ?? [];
          secList.push({
            id: `uni-${ev.id}-${cell.dateKey}`,
            title: ev.title,
            color: courseColor,
            kind: 'university',
            isDeadline,
            isCompleted,
            priorityRank: isCompleted ? 50 : isDeadline ? 0 : 15,
          });
          secMap.set(cell.dateKey, secList);
        }
      }

      for (const t of tasks) {
        if (t.deletedAt || t.isCompleted) continue;
        const effectiveKey = getTaskEffectiveDateKey(t);
        if (!effectiveKey) continue;
        if (linkedTaskKeys.has(`${effectiveKey}:${t.id}`)) continue;
        const secList = secMap.get(effectiveKey) ?? [];
        const isUrgent = t.priority === 3 || Boolean(t.isFlagged);
        secList.push({
          id: `task-${t.id}`,
          title: t.title,
          color: isUrgent ? CALENDAR_COLORS.coral : '#0EA5E9',
          kind: 'reminder',
          priorityRank: isUrgent ? 10 : 20,
        });
        secMap.set(effectiveKey, secList);
      }

      for (const list of secMap.values()) {
        list.sort((a, b) => a.priorityRank - b.priorityRank);
      }

      return {
        blocksByDate: bMap,
        multiDayEvents: mdEvents,
        holidaysByDate: holidayMap,
        secondaryByDate: secMap,
      };
    }, [allWorkBlocks, cells, tasks, universityCourses, universityEvaluations]);

  return (
    <LiquidGlassCard
      variant="tonal"
      fillHeight={fillHeight}
      style={[styles.card, style]}
      contentStyle={fillHeight ? styles.content : styles.contentAuto}
    >
      {/* Header estilo macOS Calendar */}
      <View style={styles.headerRow}>
        <Text style={[styles.monthHeadline, { color: theme.textPrimary }]}>
          {MONTH_NAMES[calendarMonth.month]} de {calendarMonth.year}
        </Text>

        <View style={styles.controlsRow}>
          <View
            style={[
              styles.segmentedNav,
              {
                backgroundColor: theme.card,
                borderColor: theme.glassBorder,
              },
            ]}
          >
            <Pressable
              onPress={onPrevMonth}
              style={styles.segArrowBtn}
              accessibilityLabel="Mes anterior"
            >
              <ChevronLeft
                size={14}
                color={theme.textPrimary}
                strokeWidth={2.2}
              />
            </Pressable>
            <Pressable onPress={onGoToday} style={styles.segTodayBtn}>
              <Text style={[styles.segTodayText, { color: theme.textPrimary }]}>
                Hoy
              </Text>
            </Pressable>
            <Pressable
              onPress={onNextMonth}
              style={styles.segArrowBtn}
              accessibilityLabel="Mes siguiente"
            >
              <ChevronRight
                size={14}
                color={theme.textPrimary}
                strokeWidth={2.2}
              />
            </Pressable>
          </View>

          {onOpenFullCalendar ? (
            <Pressable
              onPress={onOpenFullCalendar}
              style={[
                styles.openBtn,
                {
                  backgroundColor: CALENDAR_COLORS.coralSoft,
                  borderColor: CALENDAR_COLORS.coralBorder,
                },
              ]}
            >
              <Text
                style={[styles.openBtnText, { color: CALENDAR_COLORS.coral }]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {openFullCalendarLabel}
              </Text>
              <ArrowRight size={13} color={CALENDAR_COLORS.coral} strokeWidth={2.3} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Cabecera días lun..dom */}
      <View style={[styles.weekHeaderRow, { borderColor: theme.divider }]}>
        {WEEKDAY_HEADERS.map((label, idx) => (
          <Text
            key={label}
            style={[
              styles.weekHeaderLabel,
              {
                color: idx >= 5 ? theme.textMuted : theme.textSecondary,
              },
            ]}
          >
            {label}
          </Text>
        ))}
      </View>

      {/* Grilla mensual amplia estilo Apple Calendar (6x7) */}
      <View
        style={[
          fillHeight ? styles.monthTable : styles.monthTableAuto,
          { borderColor: theme.divider, backgroundColor: theme.card },
        ]}
      >
        {rows.map((row, rowIdx) => {
          const { segments: spanSegments, laneCount } = buildWeekSpanSegments(
            row,
            blocksByDate,
            multiDayEvents
          );
          const eventsMarginTop = laneCount > 0 ? 4 + laneCount * 18 : 4;
          const rowMinHeight = laneCount >= 2 ? 92 : 74;

          return (
            <View
              key={rowIdx}
              style={[
                fillHeight ? styles.weekRow : styles.weekRowAuto,
                { minHeight: rowMinHeight },
                rowIdx < rows.length - 1 && {
                  borderBottomWidth: 1,
                  borderBottomColor: theme.divider,
                },
              ]}
            >
              {/* Celdas individuales */}
              {row.map((cell, colIdx) => {
                const isSelected = cell.dateKey === selectedDateKey;
                const isToday = cell.dateKey === todayKey;
                const holiday = holidaysByDate.get(cell.dateKey) ?? null;
                const primaryShift = resolvePrimarySpanForDate(
                  blocksByDate.get(cell.dateKey) ?? []
                );
                const secItems = secondaryByDate.get(cell.dateKey) ?? [];
                const dayLabel =
                  cell.dayNumber === 1
                    ? `${cell.dayNumber} ${MONTH_SHORT_ES[cell.monthIndex] ?? ''}.`
                    : String(cell.dayNumber);

                return (
                  <Pressable
                    key={cell.dateKey}
                    onPress={() => onSelectDate(cell.dateKey)}
                    style={[
                      styles.dayCell,
                      colIdx < 6 && {
                        borderRightWidth: 1,
                        borderRightColor: theme.divider,
                      },
                      colIdx >= 5 && {
                        backgroundColor: isDark
                          ? 'rgba(255,255,255,0.015)'
                          : 'rgba(15,17,21,0.015)',
                      },
                      holiday &&
                        !isSelected && {
                          backgroundColor: isDark
                            ? 'rgba(239, 68, 68, 0.08)'
                            : 'rgba(239, 68, 68, 0.055)',
                        },
                      isSelected &&
                        !isToday && {
                          backgroundColor: CALENDAR_COLORS.coralSoft,
                        },
                      webCursor(),
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={
                      holiday
                        ? `Día ${cell.dateKey}, feriado ${holiday.name}`
                        : `Día ${cell.dateKey}`
                    }
                    accessibilityState={{ selected: isSelected }}
                  >
                    <View style={styles.cellTopRow}>
                      {primaryShift ? (
                        <View
                          style={[
                            styles.cellShiftInitialBadge,
                            {
                              backgroundColor: hexWithAlpha(
                                primaryShift.color,
                                isDark ? 0.34 : 0.18
                              ),
                              borderColor: hexWithAlpha(
                                primaryShift.color,
                                isDark ? 0.58 : 0.42
                              ),
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.cellShiftInitialText,
                              {
                                color: isDark ? '#FFFFFF' : primaryShift.color,
                              },
                            ]}
                          >
                            {primaryShift.initial}
                          </Text>
                        </View>
                      ) : (
                        <View />
                      )}

                      <View
                        style={[
                          styles.dayNumBadge,
                          isToday && {
                            backgroundColor: CALENDAR_COLORS.coral,
                          },
                          isSelected &&
                            !isToday && {
                              borderWidth: 1.5,
                              borderColor: CALENDAR_COLORS.coral,
                            },
                        ]}
                      >
                        <Text
                          style={[
                            styles.dayNumText,
                            {
                              color: isToday
                                ? '#FFFFFF'
                                : holiday && cell.inCurrentMonth
                                  ? isDark
                                    ? '#FB7185'
                                    : '#DC2626'
                                  : cell.inCurrentMonth
                                    ? theme.textPrimary
                                    : theme.textMuted,
                            },
                          ]}
                          numberOfLines={1}
                        >
                          {dayLabel}
                        </Text>
                      </View>
                    </View>

                    {/* Carril reservado para barras continuas + eventos secundarios */}
                    <View
                      style={[
                        styles.cellEventsStack,
                        { marginTop: eventsMarginTop },
                      ]}
                    >
                      {secItems.slice(0, 2).map((ev) => (
                        <View
                          key={ev.id}
                          style={[
                            styles.secondaryPill,
                            {
                              backgroundColor: hexWithAlpha(
                                ev.color,
                                isDark
                                  ? ev.isDeadline || ev.kind === 'holiday'
                                    ? 0.3
                                    : 0.24
                                  : ev.isDeadline || ev.kind === 'holiday'
                                    ? 0.18
                                    : 0.14
                              ),
                            },
                            ev.isDeadline && {
                              borderWidth: 1,
                              borderColor: CALENDAR_COLORS.coral,
                            },
                            ev.isCompleted && { opacity: 0.55 },
                          ]}
                        >
                          {ev.kind === 'university' ? (
                            <GraduationCap
                              size={8.5}
                              color={
                                ev.isDeadline ? CALENDAR_COLORS.coral : ev.color
                              }
                              strokeWidth={2.2}
                            />
                          ) : ev.kind === 'holiday' ? (
                            <Flag
                              size={8}
                              color={isDark ? '#FDA4AF' : '#DC2626'}
                              strokeWidth={2.2}
                            />
                          ) : (
                            <View
                              style={[
                                styles.secondaryDot,
                                { backgroundColor: ev.color },
                              ]}
                            />
                          )}
                          <Text
                            style={[
                              styles.secondaryText,
                              {
                                color:
                                  ev.kind === 'holiday'
                                    ? isDark
                                      ? '#FECDD3'
                                      : '#B91C1C'
                                    : isDark
                                      ? theme.textPrimary
                                      : ev.color,
                              },
                              ev.isCompleted && {
                                textDecorationLine: 'line-through',
                              },
                            ]}
                            numberOfLines={1}
                          >
                            {ev.title}
                          </Text>
                          {ev.isDeadline ? (
                            <View
                              style={[
                                styles.deadlinePulseDot,
                                { backgroundColor: CALENDAR_COLORS.coral },
                              ]}
                            />
                          ) : null}
                        </View>
                      ))}
                      {secItems.length > 2 ? (
                        <Text
                          style={[styles.moreLabel, { color: theme.textMuted }]}
                        >
                          +{secItems.length - 2}
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}

              {/* Barras continuas multi-día de Turnos, Días Libres y Eventos Multi-día */}
              {spanSegments.length > 0 ? (
                <View
                  pointerEvents="none"
                  style={[
                    styles.spanOverlayLayer,
                    { height: Math.max(17, laneCount * 18) },
                  ]}
                >
                  {spanSegments.map((seg) => {
                    const leftPct = (seg.startCol / 7) * 100;
                    const widthPct = (seg.span / 7) * 100;
                    const isMultiEvent = seg.kind === 'event';
                    const bg = hexWithAlpha(
                      seg.color,
                      isMultiEvent
                        ? isDark
                          ? 0.36
                          : 0.22
                        : isDark
                          ? 0.28
                          : 0.16
                    );

                    return (
                      <View
                        key={seg.key}
                        style={[
                          styles.spanBarOuter,
                          {
                            top: seg.lane * 18,
                            left: `${leftPct}%` as unknown as number,
                            width: `${widthPct}%` as unknown as number,
                            paddingLeft: seg.continuesLeft ? 0 : 2,
                            paddingRight: seg.continuesRight ? 0 : 2,
                          },
                        ]}
                      >
                        <View
                          style={[
                            styles.spanBarPill,
                            {
                              backgroundColor: bg,
                              borderTopLeftRadius: seg.continuesLeft ? 0 : 5,
                              borderBottomLeftRadius: seg.continuesLeft ? 0 : 5,
                              borderTopRightRadius: seg.continuesRight ? 0 : 5,
                              borderBottomRightRadius: seg.continuesRight
                                ? 0
                                : 5,
                              borderLeftWidth:
                                isMultiEvent && !seg.continuesLeft ? 2.5 : 0,
                              borderLeftColor: seg.color,
                            },
                          ]}
                        >
                          {!isMultiEvent ? (
                            <View
                              style={[
                                styles.spanIconBadge,
                                { backgroundColor: seg.color },
                              ]}
                            >
                              <Text style={styles.spanInitialText}>
                                {seg.initial}
                              </Text>
                            </View>
                          ) : null}
                          <Text
                            style={[
                              styles.spanBarText,
                              {
                                color: isDark ? '#F5F7FA' : seg.color,
                              },
                            ]}
                            numberOfLines={1}
                          >
                            {seg.label}
                          </Text>
                        </View>
                      </View>
                    );
                  })}
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
    </LiquidGlassCard>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 24,
  },
  content: {
    flex: 1,
    gap: spacing.sm,
    padding: spacing.md,
  },
  contentAuto: {
    gap: spacing.sm,
    padding: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  monthHeadline: {
    fontSize: 20,
    flexShrink: 1,
    minWidth: 0,
    ...typography.screenTitle,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
    maxWidth: '100%',
  },
  segmentedNav: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.pill,
    borderWidth: 1,
    height: 30,
    paddingHorizontal: 3,
    flexShrink: 0,
  },
  segArrowBtn: {
    width: 26,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  segTodayBtn: {
    paddingHorizontal: 8,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segTodayText: {
    fontSize: 11,
    ...typography.bodySemiBold,
  },
  openBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 30,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    borderWidth: 1,
    flexShrink: 0,
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  openBtnText: {
    fontSize: 11,
    flexShrink: 1,
    minWidth: 0,
    ...typography.bodyBold,
  },
  weekHeaderRow: {
    flexDirection: 'row',
    paddingBottom: 4,
  },
  weekHeaderLabel: {
    flex: 1,
    minWidth: 0,
    textAlign: 'right',
    paddingRight: 6,
    fontSize: 11,
    fontWeight: '600',
  },
  monthTable: {
    flex: 1,
    borderRadius: radii.md,
    borderWidth: 1,
    overflow: 'hidden',
  },
  monthTableAuto: {
    borderRadius: radii.md,
    borderWidth: 1,
    overflow: 'hidden',
  },
  weekRow: {
    flex: 1,
    minHeight: 74,
    flexDirection: 'row',
    position: 'relative',
  },
  weekRowAuto: {
    minHeight: 74,
    flexDirection: 'row',
    position: 'relative',
  },
  dayCell: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    paddingHorizontal: 3,
    paddingTop: 4,
    paddingBottom: 4,
    justifyContent: 'flex-start',
  },
  cellTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 2,
  },
  cellShiftInitialBadge: {
    minWidth: 16,
    height: 16,
    paddingHorizontal: 3,
    borderRadius: 4.5,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  cellShiftInitialText: {
    fontSize: 9,
    fontWeight: '800',
    lineHeight: 11,
  },
  dayNumBadge: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 4,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayNumText: {
    fontSize: 11,
    fontVariant: ['tabular-nums'],
    ...typography.bodySemiBold,
  },
  cellEventsStack: {
    marginTop: 22,
    gap: 2,
  },
  secondaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 15,
    paddingHorizontal: 4,
    borderRadius: 4,
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  secondaryDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    flexShrink: 0,
  },
  deadlinePulseDot: {
    width: 4.5,
    height: 4.5,
    borderRadius: 2.25,
    flexShrink: 0,
  },
  secondaryText: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    fontSize: 9.5,
    fontWeight: '600',
  },
  moreLabel: {
    fontSize: 9,
    fontWeight: '700',
    paddingLeft: 3,
  },
  spanOverlayLayer: {
    position: 'absolute',
    top: 26,
    left: 0,
    right: 0,
    height: 17,
  },
  spanBarOuter: {
    position: 'absolute',
    top: 0,
    height: 17,
  },
  spanBarPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 4,
    overflow: 'hidden',
  },
  spanIconBadge: {
    width: 13,
    height: 13,
    borderRadius: 3.5,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  spanInitialText: {
    color: '#FFFFFF',
    fontSize: 8.5,
    fontWeight: '800',
    lineHeight: 10,
  },
  spanBarText: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    fontSize: 10,
    fontWeight: '700',
  },
});

export default MiniCalendarBento;
