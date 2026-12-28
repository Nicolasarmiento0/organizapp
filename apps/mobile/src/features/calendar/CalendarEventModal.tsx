import React, { useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import type {
  WorkBlockAlertMinutes,
  WorkBlockRecord,
  WorkBlockType,
} from '@organiza/shared/schema';
import { getChileHolidaysMapForRange } from '@organiza/shared/chileHolidays';
import {
  countInclusiveDateSpanDays,
  normalizeMultiDayEndDateKey,
  resolveEffectiveEndDateKey,
} from '@organiza/shared/shiftInitials';
import {
  Bell,
  Briefcase,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Trash2,
  X,
  Zap,
} from '../../components/icons';
import { LiquidGlassCard } from '../../components/glass/LiquidGlassCard';
import { iconMetrics, radii, shadows, spacing, typography } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import {
  webModalBackdropSafeStyle,
  webVerticalScrollStyle,
} from '../../utils/webSafeArea';
import { getTodayDateKey } from '../../db/client';
import {
  ALERT_OPTIONS,
  CALENDAR_COLORS,
  MONTH_NAMES_ES,
  MONTH_SHORT_ES,
  SHIFT_COLOR_SWATCHES,
  WEEKDAY_LETTERS,
  buildMonthMatrix,
  hexWithAlpha,
  minutesToTime,
  normalizeHexColor,
  parseTimeInputSafe,
  parseTimeToMinutes,
  shiftDateKeyLocal,
  triggerCalendarHaptic,
} from './calendarUtils';

export interface CalendarEventModalProps {
  visible: boolean;
  dateKey: string;
  editingBlock: WorkBlockRecord | null;
  initialStartTime?: string;
  initialEndTime?: string;
  initialAllDay?: boolean;
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    title: string;
    blockType: WorkBlockType;
    dateKey: string;
    endDateKey: string | null;
    startTime: string;
    endTime: string;
    isAllDay: boolean;
    alertMinutesBefore: WorkBlockAlertMinutes | null;
    color: string | null;
    locationOrLink: string;
  }) => void;
  onDelete?: (blockId: string) => void;
  onOpenShiftAdjustment?: (dateKey: string) => void;
}

type DatePickerTarget = 'start' | 'end' | null;

const MULTI_DAY_PRESETS: ReadonlyArray<{ label: string; deltaDays: number }> = [
  { label: '1 día', deltaDays: 0 },
  { label: '3 días', deltaDays: 2 },
  { label: '5 días', deltaDays: 4 },
  { label: '1 semana', deltaDays: 6 },
  { label: '2 semanas', deltaDays: 13 },
];

function parseDateKeyYM(key: string): { year: number; month: number } {
  const [yStr, mStr] = key.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (Number.isFinite(y) && Number.isFinite(m) && m >= 1 && m <= 12) {
    return { year: y, month: m - 1 };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}

function formatReadableDateEs(dateKey: string): string {
  const [yStr, mStr, dStr] = dateKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return dateKey;
  }
  const shortMonth = MONTH_SHORT_ES[m - 1] ?? '';
  return `${d} ${shortMonth} ${y}`;
}

function formatShortDayMonthEs(dateKey: string): string {
  const [, mStr, dStr] = dateKey.split('-');
  const m = Number(mStr);
  const d = Number(dStr);
  if (!Number.isFinite(m) || !Number.isFinite(d)) return dateKey;
  return `${d} ${MONTH_SHORT_ES[m - 1] ?? ''}`;
}

const EVENT_TYPES: ReadonlyArray<{
  key: WorkBlockType;
  label: string;
  color: string;
}> = [
  { key: 'personal', label: 'Evento', color: CALENDAR_COLORS.coral },
  { key: 'deep_work', label: 'Deep Work', color: CALENDAR_COLORS.coral },
  { key: 'meeting', label: 'Reunión', color: '#F59E0B' },
  { key: 'work_shift', label: 'Turno', color: CALENDAR_COLORS.shiftPurple },
  { key: 'break', label: 'Día Libre', color: CALENDAR_COLORS.habitEmerald },
];

const DURATION_CHIPS: ReadonlyArray<{ label: string; minutes: number }> = [
  { label: '30m', minutes: 30 },
  { label: '45m', minutes: 45 },
  { label: '1h', minutes: 60 },
  { label: '2h', minutes: 120 },
];

export const CalendarEventModal: React.FC<CalendarEventModalProps> = ({
  visible,
  dateKey,
  editingBlock,
  initialStartTime = '10:00',
  initialEndTime = '11:00',
  initialAllDay = false,
  onClose,
  onSave,
  onDelete,
  onOpenShiftAdjustment,
}) => {
  const { theme, isDark } = useTheme();
  const { height: windowHeight } = useWindowDimensions();
  const sheetMaxHeight = Math.max(380, Math.round(windowHeight * 0.86));
  const scrollMaxHeight = Math.max(180, sheetMaxHeight - 190);
  const [title, setTitle] = useState('');
  const [blockType, setBlockType] = useState<WorkBlockType>('personal');
  const [startDateKey, setStartDateKey] = useState(dateKey);
  const [endDateKey, setEndDateKey] = useState(dateKey);
  const [activeDatePicker, setActiveDatePicker] = useState<DatePickerTarget>(null);
  const initialYM = parseDateKeyYM(dateKey);
  const [pickerYear, setPickerYear] = useState(initialYM.year);
  const [pickerMonth, setPickerMonth] = useState(initialYM.month);
  const [isAllDay, setIsAllDay] = useState(false);
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('11:00');
  const [alertMinutesBefore, setAlertMinutesBefore] =
    useState<WorkBlockAlertMinutes | null>(15);
  const [selectedColor, setSelectedColor] = useState<string | null>(null);
  const [customHexInput, setCustomHexInput] = useState('');
  const [locationOrLink, setLocationOrLink] = useState('');

  const todayKey = getTodayDateKey();

  useEffect(() => {
    if (!visible) {
      setActiveDatePicker(null);
      return;
    }
    setActiveDatePicker(null);
    if (editingBlock) {
      const nextStart = editingBlock.dateKey;
      const nextEnd = resolveEffectiveEndDateKey(
        editingBlock.dateKey,
        editingBlock.endDateKey
      );
      setTitle(editingBlock.title);
      setBlockType(editingBlock.blockType);
      setStartDateKey(nextStart);
      setEndDateKey(nextEnd);
      const ym = parseDateKeyYM(nextStart);
      setPickerYear(ym.year);
      setPickerMonth(ym.month);
      setIsAllDay(Boolean(editingBlock.isAllDay || nextEnd > nextStart));
      setStartTime(editingBlock.startTime);
      setEndTime(editingBlock.endTime);
      const alertVal = editingBlock.alertMinutesBefore;
      setAlertMinutesBefore(
        alertVal === 0 || alertVal === 15 || alertVal === 60 ? alertVal : null
      );
      setSelectedColor(editingBlock.color ?? null);
      setCustomHexInput(editingBlock.color ?? '');
      setLocationOrLink(editingBlock.locationOrLink ?? '');
    } else {
      setTitle('');
      setBlockType('personal');
      setStartDateKey(dateKey);
      setEndDateKey(dateKey);
      const ym = parseDateKeyYM(dateKey);
      setPickerYear(ym.year);
      setPickerMonth(ym.month);
      setIsAllDay(initialAllDay);
      setStartTime(initialStartTime);
      setEndTime(initialEndTime);
      setAlertMinutesBefore(15);
      setSelectedColor(null);
      setCustomHexInput('');
      setLocationOrLink('');
    }
  }, [visible, editingBlock, dateKey, initialStartTime, initialEndTime, initialAllDay]);

  const spanDays = useMemo(
    () => countInclusiveDateSpanDays(startDateKey, endDateKey),
    [startDateKey, endDateKey]
  );
  const isMultiDay = spanDays > 1;
  const effectiveAllDay = isAllDay || isMultiDay;

  const pickerCells = useMemo(
    () => buildMonthMatrix(pickerYear, pickerMonth, todayKey),
    [pickerYear, pickerMonth, todayKey]
  );
  const pickerRows = useMemo(() => {
    const rows: Array<typeof pickerCells> = [];
    for (let i = 0; i < pickerCells.length; i += 7) {
      rows.push(pickerCells.slice(i, i + 7));
    }
    return rows;
  }, [pickerCells]);
  const pickerHolidays = useMemo(() => {
    const first = pickerCells[0]?.dateKey ?? '';
    const last = pickerCells[pickerCells.length - 1]?.dateKey ?? '';
    return getChileHolidaysMapForRange(first, last);
  }, [pickerCells]);

  const openDatePickerFor = (target: 'start' | 'end') => {
    triggerCalendarHaptic('selection');
    if (activeDatePicker === target) {
      setActiveDatePicker(null);
      return;
    }
    const baseKey = target === 'start' ? startDateKey : endDateKey;
    const ym = parseDateKeyYM(baseKey);
    setPickerYear(ym.year);
    setPickerMonth(ym.month);
    setActiveDatePicker(target);
  };

  const shiftPickerMonth = (delta: number) => {
    triggerCalendarHaptic('light');
    const next = new Date(pickerYear, pickerMonth + delta, 1);
    setPickerYear(next.getFullYear());
    setPickerMonth(next.getMonth());
  };

  const handleSelectPickerDate = (pickedKey: string) => {
    triggerCalendarHaptic('selection');
    if (activeDatePicker === 'start') {
      const prevDelta = Math.max(0, spanDays - 1);
      setStartDateKey(pickedKey);
      if (prevDelta > 0) {
        const shiftedEnd = shiftDateKeyLocal(pickedKey, prevDelta);
        setEndDateKey(shiftedEnd);
      } else if (pickedKey > endDateKey) {
        setEndDateKey(pickedKey);
      }
      setActiveDatePicker('end');
    } else if (activeDatePicker === 'end') {
      if (pickedKey < startDateKey) {
        setStartDateKey(pickedKey);
        setEndDateKey(pickedKey);
      } else {
        setEndDateKey(pickedKey);
        if (pickedKey > startDateKey) {
          setIsAllDay(true);
        }
      }
      setActiveDatePicker(null);
    }
  };

  const applyMultiDayPreset = (deltaDays: number) => {
    triggerCalendarHaptic('selection');
    const nextEnd = shiftDateKeyLocal(startDateKey, deltaDays);
    setEndDateKey(nextEnd);
    if (deltaDays > 0) {
      setIsAllDay(true);
    }
  };

  const applyDurationChip = (durationMins: number) => {
    triggerCalendarHaptic('selection');
    const cleanStart = parseTimeInputSafe(startTime, '09:00');
    const startMins = parseTimeToMinutes(cleanStart);
    const nextEnd = (startMins + durationMins) % (24 * 60);
    setStartTime(cleanStart);
    setEndTime(minutesToTime(nextEnd));
  };

  const crossesMidnight =
    !effectiveAllDay &&
    parseTimeToMinutes(parseTimeInputSafe(endTime, '10:00')) <
      parseTimeToMinutes(parseTimeInputSafe(startTime, '09:00'));

  const handleSubmit = () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) return;

    const normalizedEnd = normalizeMultiDayEndDateKey(startDateKey, endDateKey);
    const finalAllDay = Boolean(effectiveAllDay || normalizedEnd);

    const cleanStart = parseTimeInputSafe(startTime, '09:00');
    let cleanEnd = parseTimeInputSafe(endTime, '10:00');
    if (parseTimeToMinutes(cleanEnd) === parseTimeToMinutes(cleanStart)) {
      cleanEnd = minutesToTime((parseTimeToMinutes(cleanStart) + 30) % (24 * 60));
    }

    triggerCalendarHaptic('success');
    onSave({
      id: editingBlock?.id,
      title: cleanTitle,
      blockType,
      dateKey: startDateKey,
      endDateKey: normalizedEnd,
      startTime: finalAllDay ? '00:00' : cleanStart,
      endTime: finalAllDay ? '23:59' : cleanEnd,
      isAllDay: finalAllDay,
      alertMinutesBefore: finalAllDay ? null : alertMinutesBefore,
      color: selectedColor,
      locationOrLink: locationOrLink.trim(),
    });
    onClose();
  };

  const headerSubtitleText = isMultiDay
    ? `${formatShortDayMonthEs(startDateKey)} – ${formatReadableDateEs(endDateKey)} · ${spanDays} días`
    : formatReadableDateEs(startDateKey);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        enabled={Platform.OS !== 'web'}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={[
          styles.backdrop,
          {
            backgroundColor: isDark
              ? 'rgba(5, 7, 10, 0.72)'
              : 'rgba(15, 17, 21, 0.28)',
          },
          webModalBackdropSafeStyle,
        ]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <LiquidGlassCard
          variant="floating"
          intensity={88}
          style={[styles.sheet, { maxHeight: sheetMaxHeight }]}
          contentStyle={styles.sheetContent}
        >
          <View style={styles.headerRow}>
            <View style={styles.headerLeft}>
              <View
                style={[
                  styles.headerIconBox,
                  {
                    backgroundColor: CALENDAR_COLORS.coralSoft,
                    borderColor: CALENDAR_COLORS.coralBorder,
                  },
                ]}
              >
                <Calendar
                  size={18}
                  color={CALENDAR_COLORS.coral}
                  strokeWidth={2}
                />
              </View>
              <View style={styles.headerTitleCol}>
                <Text style={[styles.title, { color: theme.textPrimary }]}>
                  {editingBlock ? 'Editar bloque' : 'Nuevo bloque'}
                </Text>
                <Text
                  style={[styles.subtitle, { color: theme.textSecondary }]}
                  numberOfLines={1}
                >
                  {headerSubtitleText}
                </Text>
              </View>
            </View>

            <View style={styles.headerActions}>
              {editingBlock && onDelete ? (
                <Pressable
                  onPress={() => {
                    triggerCalendarHaptic('medium');
                    onDelete(editingBlock.id);
                    onClose();
                  }}
                  style={[
                    styles.iconBtn,
                    { backgroundColor: CALENDAR_COLORS.reminderCoralSoft },
                  ]}
                  accessibilityLabel="Eliminar bloque"
                >
                  <Trash2
                    size={16}
                    color={CALENDAR_COLORS.reminderCoral}
                    strokeWidth={iconMetrics.strokeWidth}
                  />
                </Pressable>
              ) : null}
              <Pressable
                onPress={onClose}
                style={[styles.iconBtn, { backgroundColor: theme.pillBg }]}
                accessibilityLabel="Cerrar"
              >
                <X
                  size={16}
                  color={theme.textSecondary}
                  strokeWidth={iconMetrics.strokeWidth}
                />
              </Pressable>
            </View>
          </View>

          <ScrollView
            style={[{ maxHeight: scrollMaxHeight }, webVerticalScrollStyle]}
            showsVerticalScrollIndicator
            nestedScrollEnabled
            contentContainerStyle={styles.formScroll}
            keyboardShouldPersistTaps="handled"
          >
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Ej. Vacaciones, Viaje, Reunión o Turno..."
              placeholderTextColor={theme.textMuted}
              autoFocus={!editingBlock}
              style={[
                styles.titleInput,
                {
                  backgroundColor: theme.inputBg,
                  borderColor: theme.glassBorder,
                  color: theme.textPrimary,
                },
              ]}
            />

            {/* Acceso directo a Horas Extras / Modificar Turno cuando es turno laboral o día libre */}
            {onOpenShiftAdjustment &&
            (blockType === 'work_shift' || blockType === 'break') ? (
              <Pressable
                onPress={() => {
                  triggerCalendarHaptic('selection');
                  onClose();
                  onOpenShiftAdjustment(startDateKey);
                }}
                style={[
                  styles.overtimeShortcutBtn,
                  {
                    backgroundColor: CALENDAR_COLORS.coralSoft,
                    borderColor: CALENDAR_COLORS.coralBorder,
                  },
                ]}
              >
                <Zap size={14} color={CALENDAR_COLORS.coral} strokeWidth={2.2} />
                <Text
                  style={[
                    styles.overtimeShortcutText,
                    { color: CALENDAR_COLORS.coral },
                  ]}
                  numberOfLines={1}
                >
                  {blockType === 'break'
                    ? 'Agregar turno extra en este día libre'
                    : 'Extender horas extras, permutar o doble turno'}
                </Text>
                <ChevronRight
                  size={14}
                  color={CALENDAR_COLORS.coral}
                  strokeWidth={2.2}
                />
              </Pressable>
            ) : null}

            {/* Selector libre de Fechas (Inicio y Fin · Soporta varios días) */}
            <View style={styles.sectionBlock}>
              <View style={styles.dateHeaderRow}>
                <Text
                  style={[styles.sectionLabel, { color: theme.textSecondary }]}
                >
                  Fechas (Inicio y Fin)
                </Text>
                {isMultiDay ? (
                  <View
                    style={[
                      styles.multiDayCountPill,
                      {
                        backgroundColor: CALENDAR_COLORS.coralSoft,
                        borderColor: CALENDAR_COLORS.coralBorder,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.multiDayCountText,
                        { color: CALENDAR_COLORS.coral },
                      ]}
                    >
                      {spanDays} días
                    </Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.dateButtonsRow}>
                <Pressable
                  onPress={() => openDatePickerFor('start')}
                  style={[
                    styles.datePickerBtn,
                    {
                      backgroundColor: theme.inputBg,
                      borderColor:
                        activeDatePicker === 'start'
                          ? CALENDAR_COLORS.coral
                          : theme.glassBorder,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.datePickerBtnLabel,
                      { color: theme.textMuted },
                    ]}
                  >
                    Desde
                  </Text>
                  <Text
                    style={[
                      styles.datePickerBtnValue,
                      { color: theme.textPrimary },
                    ]}
                    numberOfLines={1}
                  >
                    {formatReadableDateEs(startDateKey)}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => openDatePickerFor('end')}
                  style={[
                    styles.datePickerBtn,
                    {
                      backgroundColor: theme.inputBg,
                      borderColor:
                        activeDatePicker === 'end'
                          ? CALENDAR_COLORS.coral
                          : theme.glassBorder,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.datePickerBtnLabel,
                      { color: theme.textMuted },
                    ]}
                  >
                    Hasta
                  </Text>
                  <Text
                    style={[
                      styles.datePickerBtnValue,
                      { color: theme.textPrimary },
                    ]}
                    numberOfLines={1}
                  >
                    {formatReadableDateEs(endDateKey)}
                  </Text>
                </Pressable>
              </View>

              <View style={styles.chipsRow}>
                {MULTI_DAY_PRESETS.map((preset) => {
                  const active = spanDays === preset.deltaDays + 1;
                  return (
                    <Pressable
                      key={preset.label}
                      onPress={() => applyMultiDayPreset(preset.deltaDays)}
                      style={[
                        styles.durationChip,
                        {
                          backgroundColor: active
                            ? CALENDAR_COLORS.coralSoft
                            : theme.pillBg,
                          borderColor: active
                            ? CALENDAR_COLORS.coralBorder
                            : theme.glassBorder,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.durationChipText,
                          {
                            color: active
                              ? CALENDAR_COLORS.coral
                              : theme.textSecondary,
                          },
                          active && { fontWeight: '700' },
                        ]}
                      >
                        {preset.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {activeDatePicker ? (
                <View
                  style={[
                    styles.inlineCalendarBox,
                    {
                      backgroundColor: theme.cardElevated,
                      borderColor: theme.glassBorderStrong,
                    },
                  ]}
                >
                  <View style={styles.inlineCalHeader}>
                    <Text
                      style={[
                        styles.inlineCalMonthTitle,
                        { color: theme.textPrimary },
                      ]}
                    >
                      {MONTH_NAMES_ES[pickerMonth]} {pickerYear} ·{' '}
                      {activeDatePicker === 'start'
                        ? 'Elige inicio'
                        : 'Elige término'}
                    </Text>
                    <View style={styles.inlineCalArrows}>
                      <Pressable
                        onPress={() => shiftPickerMonth(-1)}
                        style={[
                          styles.inlineCalArrowBtn,
                          {
                            backgroundColor: theme.pillBg,
                            borderColor: theme.glassBorder,
                          },
                        ]}
                        accessibilityLabel="Mes anterior"
                      >
                        <ChevronLeft
                          size={14}
                          color={theme.textPrimary}
                          strokeWidth={2.2}
                        />
                      </Pressable>
                      <Pressable
                        onPress={() => shiftPickerMonth(1)}
                        style={[
                          styles.inlineCalArrowBtn,
                          {
                            backgroundColor: theme.pillBg,
                            borderColor: theme.glassBorder,
                          },
                        ]}
                        accessibilityLabel="Mes siguiente"
                      >
                        <ChevronRight
                          size={14}
                          color={theme.textPrimary}
                          strokeWidth={2.2}
                        />
                      </Pressable>
                    </View>
                  </View>

                  <View style={styles.inlineCalWeekRow}>
                    {WEEKDAY_LETTERS.map((l, idx) => (
                      <Text
                        key={`${l}-${idx}`}
                        style={[
                          styles.inlineCalWeekday,
                          { color: theme.textMuted },
                        ]}
                      >
                        {l}
                      </Text>
                    ))}
                  </View>

                  <View style={styles.inlineCalGrid}>
                    {pickerRows.map((row, rIdx) => (
                      <View key={rIdx} style={styles.inlineCalRow}>
                        {row.map((cell) => {
                          const isStart = cell.dateKey === startDateKey;
                          const isEnd = cell.dateKey === endDateKey;
                          const isInRange =
                            cell.dateKey > startDateKey &&
                            cell.dateKey < endDateKey;
                          const isEdge = isStart || isEnd;
                          const isHol = pickerHolidays.has(cell.dateKey);

                          return (
                            <Pressable
                              key={cell.dateKey}
                              onPress={() =>
                                handleSelectPickerDate(cell.dateKey)
                              }
                              style={[
                                styles.inlineCalCell,
                                isInRange && {
                                  backgroundColor: CALENDAR_COLORS.coralSoft,
                                },
                                isEdge && {
                                  backgroundColor: CALENDAR_COLORS.coral,
                                },
                                cell.isToday &&
                                  !isEdge && {
                                    borderWidth: 1,
                                    borderColor: CALENDAR_COLORS.coral,
                                  },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.inlineCalDayText,
                                  {
                                    color: isEdge
                                      ? '#FFFFFF'
                                      : isHol && cell.inCurrentMonth
                                        ? '#EF4444'
                                        : cell.inCurrentMonth
                                          ? theme.textPrimary
                                          : theme.textMuted,
                                  },
                                  isEdge && { fontWeight: '800' },
                                ]}
                              >
                                {cell.dayNumber}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    ))}
                  </View>
                </View>
              ) : null}
            </View>

            {/* Tipo de Bloque */}
            <View style={styles.sectionBlock}>
              <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
                Categoría
              </Text>
              <View style={styles.chipsRow}>
                {EVENT_TYPES.map((t) => {
                  const active = blockType === t.key;
                  const chipColor =
                    selectedColor && active ? selectedColor : t.color;
                  return (
                    <Pressable
                      key={t.key}
                      onPress={() => {
                        triggerCalendarHaptic('selection');
                        setBlockType(t.key);
                      }}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active
                            ? hexWithAlpha(chipColor, 0.16)
                            : theme.inputBg,
                          borderColor: active
                            ? hexWithAlpha(chipColor, 0.45)
                            : theme.glassBorder,
                        },
                      ]}
                    >
                      {t.key === 'work_shift' ? (
                        <Briefcase
                          size={12}
                          color={active ? chipColor : theme.textSecondary}
                          strokeWidth={2}
                        />
                      ) : (
                        <Zap
                          size={12}
                          color={active ? chipColor : theme.textSecondary}
                          strokeWidth={2}
                        />
                      )}
                      <Text
                        style={[
                          styles.chipText,
                          { color: active ? chipColor : theme.textSecondary },
                          active && { fontWeight: '700' },
                        ]}
                      >
                        {t.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Toggle Todo el Día */}
            <View
              style={[
                styles.switchRow,
                {
                  backgroundColor: theme.inputBg,
                  borderColor: theme.glassBorder,
                },
              ]}
            >
              <View style={styles.switchLeft}>
                <Clock
                  size={15}
                  color={CALENDAR_COLORS.coral}
                  strokeWidth={2}
                />
                <View style={styles.switchLabelCol}>
                  <Text
                    style={[styles.switchLabel, { color: theme.textPrimary }]}
                  >
                    Todo el día
                  </Text>
                  {isMultiDay ? (
                    <Text
                      style={[
                        styles.switchSubLabel,
                        { color: theme.textSecondary },
                      ]}
                    >
                      Activo automáticamente para eventos de varios días
                    </Text>
                  ) : null}
                </View>
              </View>
              <Switch
                value={effectiveAllDay}
                disabled={isMultiDay}
                onValueChange={(val) => {
                  triggerCalendarHaptic('selection');
                  setIsAllDay(val);
                }}
                trackColor={{
                  false: theme.pillBg,
                  true: CALENDAR_COLORS.coral,
                }}
                thumbColor="#FFFFFF"
              />
            </View>

            {/* Horarios + Duración rápida */}
            {!effectiveAllDay ? (
              <View style={styles.sectionBlock}>
                <View style={styles.timeRow}>
                  <View style={styles.timeCol}>
                    <Text
                      style={[styles.smallLabel, { color: theme.textSecondary }]}
                    >
                      Inicio (HH:mm)
                    </Text>
                    <TextInput
                      value={startTime}
                      onChangeText={setStartTime}
                      placeholder="09:00"
                      placeholderTextColor={theme.textMuted}
                      keyboardType="numbers-and-punctuation"
                      style={[
                        styles.timeInput,
                        {
                          backgroundColor: theme.inputBg,
                          borderColor: theme.glassBorder,
                          color: theme.textPrimary,
                        },
                      ]}
                    />
                  </View>

                  <View style={styles.timeCol}>
                    <Text
                      style={[styles.smallLabel, { color: theme.textSecondary }]}
                    >
                      Fin (HH:mm)
                    </Text>
                    <TextInput
                      value={endTime}
                      onChangeText={setEndTime}
                      placeholder="10:00"
                      placeholderTextColor={theme.textMuted}
                      keyboardType="numbers-and-punctuation"
                      style={[
                        styles.timeInput,
                        {
                          backgroundColor: theme.inputBg,
                          borderColor: theme.glassBorder,
                          color: theme.textPrimary,
                        },
                      ]}
                    />
                  </View>
                </View>

                <View style={styles.chipsRow}>
                  {DURATION_CHIPS.map((d) => (
                    <Pressable
                      key={d.label}
                      onPress={() => applyDurationChip(d.minutes)}
                      style={[
                        styles.durationChip,
                        {
                          backgroundColor: theme.pillBg,
                          borderColor: theme.glassBorder,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.durationChipText,
                          { color: theme.textSecondary },
                        ]}
                      >
                        +{d.label}
                      </Text>
                    </Pressable>
                  ))}
                  {crossesMidnight ? (
                    <View
                      style={[
                        styles.overnightBadge,
                        {
                          backgroundColor: CALENDAR_COLORS.shiftPurpleSoft,
                          borderColor: CALENDAR_COLORS.shiftPurpleBorder,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.overnightBadgeText,
                          { color: CALENDAR_COLORS.shiftPurple },
                        ]}
                      >
                        Cruza medianoche (+1 día)
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
            ) : null}

            {/* Alertas Locales Escalonadas ($0 USD) */}
            {!effectiveAllDay ? (
              <View style={styles.sectionBlock}>
                <View style={styles.labelWithIcon}>
                  <Bell
                    size={12}
                    color={theme.textSecondary}
                    strokeWidth={2}
                  />
                  <Text
                    style={[styles.sectionLabel, { color: theme.textSecondary }]}
                  >
                    Alerta local ($0)
                  </Text>
                </View>
                <View style={styles.chipsRow}>
                  {ALERT_OPTIONS.map((opt) => {
                    const active = alertMinutesBefore === opt.value;
                    return (
                      <Pressable
                        key={String(opt.value)}
                        onPress={() => {
                          triggerCalendarHaptic('selection');
                          setAlertMinutesBefore(opt.value);
                        }}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active
                              ? CALENDAR_COLORS.coralSoft
                              : theme.inputBg,
                            borderColor: active
                              ? CALENDAR_COLORS.coralBorder
                              : theme.glassBorder,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            {
                              color: active
                                ? CALENDAR_COLORS.coral
                                : theme.textSecondary,
                            },
                            active && { fontWeight: '700' },
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            {/* Color de barra lateral */}
            <View style={styles.sectionBlock}>
              <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
                Color de bloque / etiqueta
              </Text>
              <View style={[styles.swatchesRow, { flexWrap: 'wrap' }]}>
                <Pressable
                  onPress={() => {
                    setSelectedColor(null);
                    setCustomHexInput('');
                  }}
                  style={[
                    styles.autoSwatch,
                    {
                      backgroundColor: theme.inputBg,
                      borderColor:
                        selectedColor === null
                          ? CALENDAR_COLORS.coral
                          : theme.glassBorder,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.autoSwatchText,
                      {
                        color:
                          selectedColor === null
                            ? CALENDAR_COLORS.coral
                            : theme.textSecondary,
                      },
                    ]}
                  >
                    Auto
                  </Text>
                </Pressable>
                {SHIFT_COLOR_SWATCHES.map((swatch) => {
                  const active =
                    selectedColor?.toUpperCase() === swatch.toUpperCase();
                  return (
                    <Pressable
                      key={swatch}
                      onPress={() => {
                        triggerCalendarHaptic('selection');
                        setSelectedColor(swatch);
                        setCustomHexInput(swatch);
                      }}
                      style={[
                        styles.colorSwatch,
                        { backgroundColor: swatch },
                        active && styles.colorSwatchActive,
                      ]}
                    />
                  );
                })}
                <TextInput
                  value={customHexInput}
                  onChangeText={(val) => {
                    setCustomHexInput(val);
                    const normalized = normalizeHexColor(val);
                    if (normalized) {
                      setSelectedColor(normalized);
                    }
                  }}
                  placeholder="#HEX"
                  placeholderTextColor={theme.textMuted}
                  autoCapitalize="characters"
                  maxLength={7}
                  style={[
                    styles.hexInput,
                    {
                      backgroundColor: theme.inputBg,
                      borderColor: theme.glassBorder,
                      color: theme.textPrimary,
                    },
                  ]}
                />
              </View>
            </View>

            {/* Ubicación o nota */}
            <View
              style={[
                styles.locationBox,
                {
                  backgroundColor: theme.inputBg,
                  borderColor: theme.glassBorder,
                },
              ]}
            >
              <MapPin size={15} color={theme.textMuted} strokeWidth={1.8} />
              <TextInput
                value={locationOrLink}
                onChangeText={setLocationOrLink}
                placeholder="Ubicación, enlace Meet o nota breve..."
                placeholderTextColor={theme.textMuted}
                style={[styles.locationInput, { color: theme.textPrimary }]}
              />
            </View>
          </ScrollView>

          <Pressable
            onPress={handleSubmit}
            style={({ pressed }) => [
              styles.saveBtn,
              { backgroundColor: CALENDAR_COLORS.coral },
              !title.trim() && { opacity: 0.45 },
              pressed && { opacity: 0.88 },
            ]}
          >
            <Text
              style={styles.saveBtnText}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {editingBlock ? 'Guardar cambios' : 'Crear en calendario'}
            </Text>
          </Pressable>
        </LiquidGlassCard>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: Platform.OS === 'web' ? 'center' : 'flex-end',
    paddingHorizontal: spacing.md,
    paddingBottom: Platform.OS === 'ios' ? spacing.xxl : spacing.lg,
  },
  sheet: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '88%',
    alignSelf: 'center',
    borderRadius: radii.xl,
    ...shadows.modal,
  },
  sheetContent: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  headerLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headerTitleCol: {
    flex: 1,
    minWidth: 0,
  },
  headerIconBox: {
    width: 36,
    height: 36,
    borderRadius: radii.squircle,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  title: {
    fontSize: 17,
    ...typography.cardTitle,
  },
  subtitle: {
    fontSize: 12,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  formScroll: {
    gap: spacing.md,
    paddingBottom: 4,
  },
  titleInput: {
    minWidth: 0,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    height: 46,
    fontSize: Platform.OS === 'web' ? 16 : 15,
    fontWeight: '600',
  },
  overtimeShortcutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  overtimeShortcutText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '700',
  },
  sectionBlock: {
    gap: 6,
  },
  labelWithIcon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '500',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  switchLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  switchLabelCol: {
    flex: 1,
    minWidth: 0,
  },
  switchLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  switchSubLabel: {
    fontSize: 11,
    marginTop: 1,
  },
  dateHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  multiDayCountPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  multiDayCountText: {
    fontSize: 11,
    fontWeight: '700',
  },
  dateButtonsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  datePickerBtn: {
    flex: 1,
    minWidth: 0,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 2,
  },
  datePickerBtnLabel: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  datePickerBtnValue: {
    fontSize: 13,
    fontWeight: '700',
  },
  inlineCalendarBox: {
    borderWidth: 1,
    borderRadius: radii.md,
    padding: 10,
    gap: 6,
    marginTop: 2,
  },
  inlineCalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  inlineCalMonthTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    fontWeight: '700',
  },
  inlineCalArrows: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  inlineCalArrowBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineCalWeekRow: {
    flexDirection: 'row',
  },
  inlineCalWeekday: {
    flex: 1,
    textAlign: 'center',
    fontSize: 10,
    fontWeight: '700',
  },
  inlineCalGrid: {
    gap: 2,
  },
  inlineCalRow: {
    flexDirection: 'row',
    gap: 2,
  },
  inlineCalCell: {
    flex: 1,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineCalDayText: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  timeRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  timeCol: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  smallLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  timeInput: {
    minWidth: 0,
    borderWidth: 1,
    borderRadius: radii.squircle,
    paddingHorizontal: spacing.md,
    height: 40,
    fontSize: Platform.OS === 'web' ? 16 : 15,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  durationChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  durationChipText: {
    fontSize: 11,
    fontWeight: '600',
  },
  overnightBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  overnightBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  hexInput: {
    width: Platform.OS === 'web' ? 92 : 78,
    minWidth: 0,
    height: Platform.OS === 'web' ? 34 : 28,
    borderWidth: 1,
    borderRadius: radii.squircle,
    paddingHorizontal: 8,
    fontSize: Platform.OS === 'web' ? 16 : 11,
    fontWeight: '700',
    textAlign: 'center',
  },
  swatchesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  autoSwatch: {
    paddingHorizontal: 10,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  autoSwatchText: {
    fontSize: 11,
    fontWeight: '700',
  },
  colorSwatch: {
    width: 26,
    height: 26,
    borderRadius: 13,
  },
  colorSwatchActive: {
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.12 }],
  },
  locationBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    height: 42,
  },
  locationInput: {
    flex: 1,
    minWidth: 0,
    fontSize: Platform.OS === 'web' ? 16 : 13,
  },
  saveBtn: {
    borderRadius: radii.md,
    height: 46,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    flexShrink: 1,
    minWidth: 0,
  },
});

export default CalendarEventModal;
