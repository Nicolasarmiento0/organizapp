import React, { useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import type { WorkBlockRecord } from '@organiza/shared/schema';
import { getChileHolidayForDate } from '@organiza/shared/chileHolidays';
import {
  STANDARD_SHIFTS_6X4,
  computeExtendedShiftTimes,
  computeShiftDurationMinutes,
  detectStandardShiftSlot,
  formatClpAmount,
  formatExtraMinutesLabel,
  isShiftModifiedOrExtra,
} from '@organiza/shared/shiftTime';
import {
  DEFAULT_ORDINARY_HOURLY_RATE_CLP,
  DEFAULT_OVERTIME_MULTIPLIER_PERCENT,
  computeOvertimePayClp,
} from '@organiza/shared/payrollPeriod';
import {
  Briefcase,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Plus,
  RotateCcw,
  Trash2,
  X,
  Zap,
} from '../../components/icons';
import { LiquidGlassCard } from '../../components/glass/LiquidGlassCard';
import {
  iconMetrics,
  radii,
  shadows,
  spacing,
  typography,
} from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import {
  webModalBackdropSafeStyle,
  webVerticalScrollStyle,
} from '../../utils/webSafeArea';
import {
  CALENDAR_COLORS,
  formatDateHeadlineEs,
  hexWithAlpha,
  parseTimeInputSafe,
  shiftDateKeyLocal,
  triggerCalendarHaptic,
} from './calendarUtils';
import type {
  AddExtraShiftInput,
  ExtendShiftInput,
  SwapShiftInput,
} from './useCalendarSchedule';

export interface ShiftAdjustmentModalProps {
  visible: boolean;
  initialDateKey: string;
  todayKey: string;
  allWorkBlocks: WorkBlockRecord[];
  overtimeHourlyRate?: number;
  onExtendShift: (input: ExtendShiftInput) => boolean;
  onSwapShift: (input: SwapShiftInput) => boolean;
  onAddExtraOrDoubleShift: (input: AddExtraShiftInput) => WorkBlockRecord;
  onRevertShift: (blockId: string) => boolean;
  onClose: () => void;
}

type AdjustmentMode = 'extend' | 'swap' | 'double' | 'extra';
type StandardSlotKey = 'morning' | 'afternoon' | 'night';

const EXTRA_HOUR_PRESETS: ReadonlyArray<{ label: string; minutes: number }> = [
  { label: '+1h', minutes: 60 },
  { label: '+2h', minutes: 120 },
  { label: '+3h', minutes: 180 },
  { label: '+4h', minutes: 240 },
  { label: '+6h', minutes: 360 },
  { label: '+8h', minutes: 480 },
];

const EXTRA_SHIFT_DURATION_PRESETS: ReadonlyArray<{
  label: string;
  minutes: number;
}> = [
  { label: '4h', minutes: 240 },
  { label: '6h', minutes: 360 },
  { label: '8h', minutes: 480 },
  { label: '12h', minutes: 720 },
];

const SLOT_LIST: ReadonlyArray<StandardSlotKey> = [
  'morning',
  'afternoon',
  'night',
];

const DEFAULT_OT_RATE = Math.round(
  (DEFAULT_ORDINARY_HOURLY_RATE_CLP * DEFAULT_OVERTIME_MULTIPLIER_PERCENT) / 100
);

export const ShiftAdjustmentModal: React.FC<ShiftAdjustmentModalProps> = ({
  visible,
  initialDateKey,
  todayKey,
  allWorkBlocks,
  overtimeHourlyRate = DEFAULT_OT_RATE,
  onExtendShift,
  onSwapShift,
  onAddExtraOrDoubleShift,
  onRevertShift,
  onClose,
}) => {
  const { theme, isDark } = useTheme();
  const { height: windowHeight } = useWindowDimensions();
  const sheetMaxHeight = Math.max(420, Math.round(windowHeight * 0.88));
  const scrollMaxHeight = Math.max(200, sheetMaxHeight - 196);

  const [dateKey, setDateKey] = useState(initialDateKey);
  const [dateInput, setDateInput] = useState(initialDateKey);
  const [mode, setMode] = useState<AdjustmentMode>('extend');

  // Extensión de jornada
  const [extendMinutes, setExtendMinutes] = useState<number>(240);
  const [extendCustomHours, setExtendCustomHours] = useState<string>('4');
  const [extendDirection, setExtendDirection] = useState<'after' | 'before'>(
    'after'
  );

  // Permuta / Cambio de turno
  const [swapSlot, setSwapSlot] = useState<StandardSlotKey>('afternoon');
  const [swapExtraMinutes, setSwapExtraMinutes] = useState<number>(0);

  // Turno extra / Doble turno
  const [extraSlot, setExtraSlot] = useState<StandardSlotKey | 'custom'>(
    'morning'
  );
  const [extraTitle, setExtraTitle] = useState<string>('Turno Extra Mañana');
  const [extraStartTime, setExtraStartTime] = useState<string>(
    STANDARD_SHIFTS_6X4.morning.startTime
  );
  const [extraEndTime, setExtraEndTime] = useState<string>(
    STANDARD_SHIFTS_6X4.morning.endTime
  );
  const [extraColor, setExtraColor] = useState<string>(
    STANDARD_SHIFTS_6X4.morning.color
  );
  const [notes, setNotes] = useState<string>('');

  const shiftsOnDate = useMemo(
    () =>
      allWorkBlocks
        .filter(
          (b) => !b.deletedAt && b.dateKey === dateKey && b.blockType === 'work_shift'
        )
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [allWorkBlocks, dateKey]
  );

  const restOnDate = useMemo(
    () =>
      allWorkBlocks.find(
        (b) => !b.deletedAt && b.dateKey === dateKey && b.blockType === 'break'
      ) ?? null,
    [allWorkBlocks, dateKey]
  );

  const baseShift = useMemo(
    () =>
      shiftsOnDate.find((b) => {
        const k = b.shiftKind ?? 'regular';
        return k === 'regular' || k === 'swapped';
      }) ?? null,
    [shiftsOnDate]
  );

  const extraShiftsOnDate = useMemo(
    () =>
      shiftsOnDate.filter((b) => {
        const k = b.shiftKind ?? 'regular';
        return k === 'extra_shift' || k === 'double_shift';
      }),
    [shiftsOnDate]
  );

  const holiday = useMemo(() => getChileHolidayForDate(dateKey), [dateKey]);

  useEffect(() => {
    if (visible) {
      setDateKey(initialDateKey);
      setDateInput(initialDateKey);
    }
  }, [visible, initialDateKey]);

  // Sincronizar modo y valores por defecto cada vez que cambia la fecha o el turno base
  useEffect(() => {
    if (!visible) return;
    if (baseShift) {
      setMode('extend');
      const existingExtra =
        baseShift.extraMinutes > 0 ? baseShift.extraMinutes : 240;
      setExtendMinutes(existingExtra);
      setExtendCustomHours(
        existingExtra % 60 === 0
          ? String(existingExtra / 60)
          : (existingExtra / 60).toFixed(1)
      );
      setExtendDirection('after');

      const currentSlot = detectStandardShiftSlot(baseShift.title) ?? 'morning';
      const altSlot: StandardSlotKey =
        currentSlot === 'morning'
          ? 'afternoon'
          : currentSlot === 'afternoon'
            ? 'night'
            : 'morning';
      setSwapSlot(altSlot);
      setSwapExtraMinutes(
        baseShift.shiftKind === 'swapped' ? baseShift.extraMinutes : 0
      );

      // Para doble turno, proponer el turno siguiente por defecto
      const stdAlt = STANDARD_SHIFTS_6X4[altSlot];
      setExtraSlot(altSlot);
      setExtraTitle(`Doble Turno · ${stdAlt.shortLabel}`);
      setExtraStartTime(stdAlt.startTime);
      setExtraEndTime(stdAlt.endTime);
      setExtraColor(stdAlt.color);
      setNotes(baseShift.overtimeNotes ?? '');
    } else {
      setMode('extra');
      const std = STANDARD_SHIFTS_6X4.morning;
      setExtraSlot('morning');
      setExtraTitle(`Turno Extra · ${std.shortLabel}`);
      setExtraStartTime(std.startTime);
      setExtraEndTime(std.endTime);
      setExtraColor(std.color);
      setNotes('');
    }
  }, [visible, dateKey, baseShift]);

  const changeDate = (nextKey: string) => {
    triggerCalendarHaptic('selection');
    setDateKey(nextKey);
    setDateInput(nextKey);
  };

  const handleDateInputChange = (val: string) => {
    setDateInput(val);
    if (/^\d{4}-\d{2}-\d{2}$/.test(val.trim())) {
      setDateKey(val.trim());
    }
  };

  const selectExtraPresetSlot = (
    slotKey: StandardSlotKey,
    forDouble: boolean
  ) => {
    triggerCalendarHaptic('selection');
    const std = STANDARD_SHIFTS_6X4[slotKey];
    setExtraSlot(slotKey);
    setExtraTitle(
      forDouble
        ? `Doble Turno · ${std.shortLabel}`
        : `Turno Extra · ${std.shortLabel}`
    );
    setExtraStartTime(std.startTime);
    setExtraEndTime(std.endTime);
    setExtraColor(std.color);
  };

  const applyExtraDurationPreset = (minutes: number) => {
    triggerCalendarHaptic('selection');
    const cleanStart = parseTimeInputSafe(extraStartTime, '08:00');
    const times = computeExtendedShiftTimes(cleanStart, cleanStart, minutes, 'after');
    setExtraSlot('custom');
    setExtraStartTime(cleanStart);
    setExtraEndTime(times.endTime);
  };

  const extendPreview = useMemo(() => {
    if (!baseShift) return null;
    const plannedStart = baseShift.plannedStartTime || baseShift.startTime;
    const plannedEnd = baseShift.plannedEndTime || baseShift.endTime;
    const times = computeExtendedShiftTimes(
      plannedStart,
      plannedEnd,
      extendMinutes,
      extendDirection
    );
    return {
      plannedRange: `${plannedStart}–${plannedEnd}`,
      newRange: `${times.startTime}–${times.endTime}`,
      startTime: times.startTime,
      endTime: times.endTime,
      payClp: computeOvertimePayClp(extendMinutes, overtimeHourlyRate),
    };
  }, [baseShift, extendMinutes, extendDirection, overtimeHourlyRate]);

  const swapPreview = useMemo(() => {
    const std = STANDARD_SHIFTS_6X4[swapSlot];
    const times =
      swapExtraMinutes > 0
        ? computeExtendedShiftTimes(
            std.startTime,
            std.endTime,
            swapExtraMinutes,
            'after'
          )
        : { startTime: std.startTime, endTime: std.endTime };
    return {
      title: std.title,
      color: std.color,
      startTime: times.startTime,
      endTime: times.endTime,
      payClp: computeOvertimePayClp(swapExtraMinutes, overtimeHourlyRate),
    };
  }, [swapSlot, swapExtraMinutes, overtimeHourlyRate]);

  const extraShiftMinutes = useMemo(() => {
    const cleanS = parseTimeInputSafe(extraStartTime, '08:00');
    const cleanE = parseTimeInputSafe(extraEndTime, '16:00');
    return computeShiftDurationMinutes(cleanS, cleanE);
  }, [extraStartTime, extraEndTime]);

  const extraShiftPayClp = useMemo(
    () => computeOvertimePayClp(extraShiftMinutes, overtimeHourlyRate),
    [extraShiftMinutes, overtimeHourlyRate]
  );

  const handleSave = () => {
    if (mode === 'extend' && baseShift && extendPreview) {
      onExtendShift({
        blockId: baseShift.id,
        extraMinutes: extendMinutes,
        direction: extendDirection,
        customStartTime: extendPreview.startTime,
        customEndTime: extendPreview.endTime,
        notes,
      });
      onClose();
      return;
    }

    if (mode === 'swap' && baseShift) {
      onSwapShift({
        blockId: baseShift.id,
        newTitle: swapPreview.title,
        newStartTime: swapPreview.startTime,
        newEndTime: swapPreview.endTime,
        newColor: swapPreview.color,
        extraMinutes: swapExtraMinutes,
        notes,
      });
      onClose();
      return;
    }

    const cleanS = parseTimeInputSafe(extraStartTime, '08:00');
    const cleanE = parseTimeInputSafe(extraEndTime, '16:00');
    const mins = computeShiftDurationMinutes(cleanS, cleanE);
    if (mins <= 0) return;

    onAddExtraOrDoubleShift({
      dateKey,
      kind: mode === 'double' && baseShift ? 'double_shift' : 'extra_shift',
      title:
        extraTitle.trim() ||
        (mode === 'double' ? 'Doble Turno' : 'Turno Extra'),
      startTime: cleanS,
      endTime: cleanE,
      color: extraColor,
      extraMinutes: mins,
      notes,
    });
    onClose();
  };

  const canSubmit =
    mode === 'extend'
      ? Boolean(baseShift && extendMinutes > 0)
      : mode === 'swap'
        ? Boolean(baseShift)
        : extraShiftMinutes > 0;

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
              ? 'rgba(5, 7, 10, 0.76)'
              : 'rgba(15, 17, 21, 0.34)',
          },
          webModalBackdropSafeStyle,
        ]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <LiquidGlassCard
          variant="floating"
          intensity={90}
          style={[styles.sheet, { maxHeight: sheetMaxHeight }]}
          contentStyle={styles.sheetContent}
        >
          {/* Cabecera */}
          <View style={styles.headerRow}>
            <View style={styles.headerLeft}>
              <View
                style={[
                  styles.headerBadge,
                  {
                    backgroundColor: CALENDAR_COLORS.coralSoft,
                    borderColor: CALENDAR_COLORS.coralBorder,
                  },
                ]}
              >
                <Zap size={17} color={CALENDAR_COLORS.coral} strokeWidth={2.2} />
              </View>
              <View style={styles.headerTextCol}>
                <Text style={[styles.title, { color: theme.textPrimary }]}>
                  Turnos Extras y Ajustes
                </Text>
                <Text
                  style={[styles.subtitle, { color: theme.textSecondary }]}
                  numberOfLines={1}
                >
                  Tarifa hora extra: {formatClpAmount(overtimeHourlyRate)}/h
                </Text>
              </View>
            </View>

            <Pressable
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: theme.pillBg }]}
              accessibilityLabel="Cerrar modal de turnos extras"
            >
              <X
                size={16}
                color={theme.textSecondary}
                strokeWidth={iconMetrics.strokeWidth}
              />
            </Pressable>
          </View>

          <ScrollView
            style={[{ maxHeight: scrollMaxHeight }, webVerticalScrollStyle]}
            showsVerticalScrollIndicator
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.scrollBody}
          >
            {/* Selector de Fecha */}
            <View
              style={[
                styles.dateCard,
                {
                  backgroundColor: theme.inputBg,
                  borderColor: theme.glassBorder,
                },
              ]}
            >
              <View style={styles.dateNavRow}>
                <Pressable
                  onPress={() => changeDate(shiftDateKeyLocal(dateKey, -1))}
                  style={[
                    styles.dateArrowBtn,
                    {
                      backgroundColor: theme.card,
                      borderColor: theme.glassBorder,
                    },
                  ]}
                  accessibilityLabel="Día anterior"
                >
                  <ChevronLeft size={15} color={theme.textPrimary} />
                </Pressable>

                <View style={styles.dateCenterCol}>
                  <Text
                    style={[styles.dateHeadline, { color: theme.textPrimary }]}
                  >
                    {formatDateHeadlineEs(dateKey, todayKey)}
                  </Text>
                  <TextInput
                    value={dateInput}
                    onChangeText={handleDateInputChange}
                    placeholder="AAAA-MM-DD"
                    placeholderTextColor={theme.textMuted}
                    style={[
                      styles.dateIsoInput,
                      {
                        color: theme.textSecondary,
                        borderColor: theme.glassBorder,
                      },
                    ]}
                  />
                </View>

                <Pressable
                  onPress={() => changeDate(shiftDateKeyLocal(dateKey, 1))}
                  style={[
                    styles.dateArrowBtn,
                    {
                      backgroundColor: theme.card,
                      borderColor: theme.glassBorder,
                    },
                  ]}
                  accessibilityLabel="Día siguiente"
                >
                  <ChevronRight size={15} color={theme.textPrimary} />
                </Pressable>
              </View>

              {/* Estado actual del día */}
              <View style={styles.dayStatusWrap}>
                {baseShift ? (
                  <View
                    style={[
                      styles.statusChip,
                      {
                        backgroundColor: hexWithAlpha(
                          baseShift.color || CALENDAR_COLORS.shiftPurple,
                          0.16
                        ),
                        borderColor: hexWithAlpha(
                          baseShift.color || CALENDAR_COLORS.shiftPurple,
                          0.42
                        ),
                      },
                    ]}
                  >
                    <Briefcase
                      size={12}
                      color={baseShift.color || CALENDAR_COLORS.shiftPurple}
                    />
                    <Text
                      style={[
                        styles.statusChipText,
                        { color: theme.textPrimary },
                      ]}
                    >
                      {baseShift.title} · {baseShift.startTime}–{baseShift.endTime}
                      {baseShift.extraMinutes > 0
                        ? ` (${formatExtraMinutesLabel(baseShift.extraMinutes)})`
                        : ''}
                    </Text>
                  </View>
                ) : restOnDate ? (
                  <View
                    style={[
                      styles.statusChip,
                      {
                        backgroundColor: hexWithAlpha('#059669', 0.15),
                        borderColor: hexWithAlpha('#059669', 0.4),
                      },
                    ]}
                  >
                    <Text
                      style={[styles.statusChipText, { color: '#059669' }]}
                    >
                      {restOnDate.title} (turno extra se suma íntegro)
                    </Text>
                  </View>
                ) : (
                  <View
                    style={[
                      styles.statusChip,
                      {
                        backgroundColor: theme.card,
                        borderColor: theme.glassBorder,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusChipText,
                        { color: theme.textSecondary },
                      ]}
                    >
                      Sin turno base agendado este día
                    </Text>
                  </View>
                )}

                {holiday ? (
                  <View
                    style={[
                      styles.statusChip,
                      {
                        backgroundColor: 'rgba(239, 68, 68, 0.14)',
                        borderColor: 'rgba(239, 68, 68, 0.36)',
                      },
                    ]}
                  >
                    <Flag size={11} color="#EF4444" />
                    <Text
                      style={[styles.statusChipText, { color: '#EF4444' }]}
                    >
                      Feriado: {holiday.shortName}
                    </Text>
                  </View>
                ) : null}
              </View>

              {/* Turnos modificados / extras ya existentes este día (con opción de revertir/eliminar) */}
              {(baseShift && isShiftModifiedOrExtra(baseShift)) ||
              extraShiftsOnDate.length > 0 ? (
                <View style={styles.existingAdjustmentsList}>
                  {baseShift && isShiftModifiedOrExtra(baseShift) ? (
                    <View
                      style={[
                        styles.existingRow,
                        {
                          backgroundColor: theme.card,
                          borderColor: theme.glassBorder,
                        },
                      ]}
                    >
                      <View style={styles.existingTextCol}>
                        <Text
                          style={[
                            styles.existingTitle,
                            { color: theme.textPrimary },
                          ]}
                        >
                          {baseShift.shiftKind === 'swapped'
                            ? `Permuta: ${baseShift.plannedTitle || 'Base'} → ${baseShift.title}`
                            : `Jornada extendida (${formatExtraMinutesLabel(baseShift.extraMinutes)})`}
                        </Text>
                        <Text
                          style={[
                            styles.existingSub,
                            { color: theme.textSecondary },
                          ]}
                        >
                          {baseShift.plannedStartTime && baseShift.plannedEndTime
                            ? `Base ${baseShift.plannedStartTime}–${baseShift.plannedEndTime} · `
                            : ''}
                          Actual {baseShift.startTime}–{baseShift.endTime}
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => onRevertShift(baseShift.id)}
                        style={[
                          styles.revertMiniBtn,
                          {
                            backgroundColor: CALENDAR_COLORS.coralSoft,
                            borderColor: CALENDAR_COLORS.coralBorder,
                          },
                        ]}
                      >
                        <RotateCcw size={12} color={CALENDAR_COLORS.coral} />
                        <Text
                          style={[
                            styles.revertMiniText,
                            { color: CALENDAR_COLORS.coral },
                          ]}
                        >
                          Revertir
                        </Text>
                      </Pressable>
                    </View>
                  ) : null}

                  {extraShiftsOnDate.map((ex) => (
                    <View
                      key={ex.id}
                      style={[
                        styles.existingRow,
                        {
                          backgroundColor: theme.card,
                          borderColor: hexWithAlpha(
                            ex.color || CALENDAR_COLORS.coral,
                            0.4
                          ),
                        },
                      ]}
                    >
                      <View style={styles.existingTextCol}>
                        <Text
                          style={[
                            styles.existingTitle,
                            { color: theme.textPrimary },
                          ]}
                        >
                          {ex.title} ·{' '}
                          {formatExtraMinutesLabel(ex.extraMinutes)}
                        </Text>
                        <Text
                          style={[
                            styles.existingSub,
                            { color: theme.textSecondary },
                          ]}
                        >
                          {ex.startTime}–{ex.endTime} ·{' '}
                          {formatClpAmount(
                            computeOvertimePayClp(
                              ex.extraMinutes,
                              overtimeHourlyRate
                            )
                          )}
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => onRevertShift(ex.id)}
                        style={[
                          styles.revertMiniBtn,
                          {
                            backgroundColor: 'rgba(239, 68, 68, 0.14)',
                            borderColor: 'rgba(239, 68, 68, 0.34)',
                          },
                        ]}
                      >
                        <Trash2 size={12} color="#EF4444" />
                        <Text
                          style={[styles.revertMiniText, { color: '#EF4444' }]}
                        >
                          Quitar
                        </Text>
                      </Pressable>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>

            {/* Selector de Acción */}
            {baseShift ? (
              <View
                style={[
                  styles.modeBar,
                  {
                    backgroundColor: theme.inputBg,
                    borderColor: theme.glassBorder,
                  },
                ]}
              >
                {(
                  [
                    { key: 'extend' as const, label: 'Extender (+h)' },
                    { key: 'swap' as const, label: 'Cambiar turno' },
                    { key: 'double' as const, label: 'Doble turno' },
                  ] as const
                ).map((item) => {
                  const active = mode === item.key;
                  return (
                    <Pressable
                      key={item.key}
                      onPress={() => {
                        triggerCalendarHaptic('selection');
                        setMode(item.key);
                      }}
                      style={[
                        styles.modeBtn,
                        active && { backgroundColor: CALENDAR_COLORS.coral },
                      ]}
                    >
                      <Text
                        style={[
                          styles.modeBtnText,
                          { color: active ? '#FFFFFF' : theme.textSecondary },
                        ]}
                        numberOfLines={1}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            {/* MODO 1: EXTENDER JORNADA */}
            {mode === 'extend' && baseShift && extendPreview ? (
              <View style={styles.sectionBlock}>
                <Text
                  style={[styles.sectionLabel, { color: theme.textSecondary }]}
                >
                  ¿Cuándo trabajaste las horas extras?
                </Text>
                <View style={styles.dualRow}>
                  {(
                    [
                      { key: 'after' as const, label: 'Me quedé después' },
                      { key: 'before' as const, label: 'Entré antes' },
                    ] as const
                  ).map((dir) => {
                    const active = extendDirection === dir.key;
                    return (
                      <Pressable
                        key={dir.key}
                        onPress={() => {
                          triggerCalendarHaptic('selection');
                          setExtendDirection(dir.key);
                        }}
                        style={[
                          styles.choicePill,
                          {
                            backgroundColor: active
                              ? CALENDAR_COLORS.coralSoft
                              : theme.inputBg,
                            borderColor: active
                              ? CALENDAR_COLORS.coral
                              : theme.glassBorder,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.choicePillText,
                            {
                              color: active
                                ? CALENDAR_COLORS.coral
                                : theme.textSecondary,
                            },
                          ]}
                        >
                          {dir.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text
                  style={[styles.sectionLabel, { color: theme.textSecondary }]}
                >
                  Horas extras a agregar
                </Text>
                <View style={styles.chipsWrap}>
                  {EXTRA_HOUR_PRESETS.map((p) => {
                    const active = extendMinutes === p.minutes;
                    return (
                      <Pressable
                        key={p.label}
                        onPress={() => {
                          triggerCalendarHaptic('selection');
                          setExtendMinutes(p.minutes);
                          setExtendCustomHours(String(p.minutes / 60));
                        }}
                        style={[
                          styles.presetChip,
                          {
                            backgroundColor: active
                              ? CALENDAR_COLORS.coral
                              : theme.inputBg,
                            borderColor: active
                              ? CALENDAR_COLORS.coral
                              : theme.glassBorder,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.presetChipText,
                            { color: active ? '#FFFFFF' : theme.textPrimary },
                          ]}
                        >
                          {p.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={styles.customHoursRow}>
                  <Text
                    style={[
                      styles.customHoursLabel,
                      { color: theme.textSecondary },
                    ]}
                  >
                    O ingresa horas exactas (ej. 1.5 o 4):
                  </Text>
                  <TextInput
                    value={extendCustomHours}
                    onChangeText={(val) => {
                      setExtendCustomHours(val);
                      const num = Number(val.replace(',', '.'));
                      if (Number.isFinite(num) && num >= 0 && num <= 16) {
                        setExtendMinutes(Math.round(num * 60));
                      }
                    }}
                    keyboardType="decimal-pad"
                    placeholder="4"
                    placeholderTextColor={theme.textMuted}
                    style={[
                      styles.hoursInput,
                      {
                        backgroundColor: theme.inputBg,
                        borderColor: theme.glassBorder,
                        color: theme.textPrimary,
                      },
                    ]}
                  />
                </View>

                <View
                  style={[
                    styles.previewBox,
                    {
                      backgroundColor: CALENDAR_COLORS.coralSoft,
                      borderColor: CALENDAR_COLORS.coralBorder,
                    },
                  ]}
                >
                  <Clock size={15} color={CALENDAR_COLORS.coral} />
                  <View style={styles.previewTextCol}>
                    <Text
                      style={[
                        styles.previewHeadline,
                        { color: theme.textPrimary },
                      ]}
                    >
                      {extendPreview.plannedRange} → {extendPreview.newRange} (
                      {formatExtraMinutesLabel(extendMinutes)})
                    </Text>
                    <Text
                      style={[
                        styles.previewSub,
                        { color: CALENDAR_COLORS.coral },
                      ]}
                    >
                      Pago estimado extra: {formatClpAmount(extendPreview.payClp)}
                    </Text>
                  </View>
                </View>
              </View>
            ) : null}

            {/* MODO 2: CAMBIAR / PERMUTAR TURNO */}
            {mode === 'swap' && baseShift ? (
              <View style={styles.sectionBlock}>
                <Text
                  style={[styles.sectionLabel, { color: theme.textSecondary }]}
                >
                  ¿Qué turno realizaste finalmente?
                </Text>
                <View style={styles.slotPickerRow}>
                  {SLOT_LIST.map((sk) => {
                    const std = STANDARD_SHIFTS_6X4[sk];
                    const active = swapSlot === sk;
                    return (
                      <Pressable
                        key={sk}
                        onPress={() => {
                          triggerCalendarHaptic('selection');
                          setSwapSlot(sk);
                        }}
                        style={[
                          styles.slotOptionCard,
                          {
                            backgroundColor: active
                              ? hexWithAlpha(std.color, 0.18)
                              : theme.inputBg,
                            borderColor: active ? std.color : theme.glassBorder,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.slotOptionTitle,
                            { color: active ? std.color : theme.textPrimary },
                          ]}
                        >
                          {std.shortLabel}
                        </Text>
                        <Text
                          style={[
                            styles.slotOptionTime,
                            { color: theme.textSecondary },
                          ]}
                        >
                          {std.startTime}–{std.endTime}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text
                  style={[styles.sectionLabel, { color: theme.textSecondary }]}
                >
                  ¿Además hiciste horas extras en este turno? (opcional)
                </Text>
                <View style={styles.chipsWrap}>
                  {[0, 60, 120, 240, 360].map((mins) => {
                    const active = swapExtraMinutes === mins;
                    return (
                      <Pressable
                        key={mins}
                        onPress={() => {
                          triggerCalendarHaptic('selection');
                          setSwapExtraMinutes(mins);
                        }}
                        style={[
                          styles.presetChip,
                          {
                            backgroundColor: active
                              ? CALENDAR_COLORS.coral
                              : theme.inputBg,
                            borderColor: active
                              ? CALENDAR_COLORS.coral
                              : theme.glassBorder,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.presetChipText,
                            { color: active ? '#FFFFFF' : theme.textPrimary },
                          ]}
                        >
                          {mins === 0 ? 'Sin extras (0h)' : formatExtraMinutesLabel(mins)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View
                  style={[
                    styles.previewBox,
                    {
                      backgroundColor: theme.inputBg,
                      borderColor: hexWithAlpha(swapPreview.color, 0.45),
                    },
                  ]}
                >
                  <Briefcase size={15} color={swapPreview.color} />
                  <View style={styles.previewTextCol}>
                    <Text
                      style={[
                        styles.previewHeadline,
                        { color: theme.textPrimary },
                      ]}
                    >
                      {swapPreview.title} · {swapPreview.startTime}–
                      {swapPreview.endTime}
                    </Text>
                    <Text
                      style={[styles.previewSub, { color: theme.textSecondary }]}
                    >
                      {swapExtraMinutes > 0
                        ? `Incluye ${formatExtraMinutesLabel(swapExtraMinutes)} (${formatClpAmount(swapPreview.payClp)} est.)`
                        : 'Solo cambio de horario (no suma horas extras)'}
                    </Text>
                  </View>
                </View>
              </View>
            ) : null}

            {/* MODO 3 y 4: TURNO EXTRA EN DÍA LIBRE O DOBLE TURNO */}
            {mode === 'extra' || mode === 'double' ? (
              <View style={styles.sectionBlock}>
                <Text
                  style={[styles.sectionLabel, { color: theme.textSecondary }]}
                >
                  {mode === 'double'
                    ? 'Selecciona el 2° turno realizado hoy'
                    : 'Selecciona el turno extra realizado'}
                </Text>

                <View style={styles.slotPickerRow}>
                  {SLOT_LIST.map((sk) => {
                    const std = STANDARD_SHIFTS_6X4[sk];
                    const active = extraSlot === sk;
                    return (
                      <Pressable
                        key={sk}
                        onPress={() =>
                          selectExtraPresetSlot(sk, mode === 'double')
                        }
                        style={[
                          styles.slotOptionCard,
                          {
                            backgroundColor: active
                              ? hexWithAlpha(std.color, 0.18)
                              : theme.inputBg,
                            borderColor: active ? std.color : theme.glassBorder,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.slotOptionTitle,
                            { color: active ? std.color : theme.textPrimary },
                          ]}
                        >
                          {std.shortLabel}
                        </Text>
                        <Text
                          style={[
                            styles.slotOptionTime,
                            { color: theme.textSecondary },
                          ]}
                        >
                          {std.startTime}–{std.endTime}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text
                  style={[styles.sectionLabel, { color: theme.textSecondary }]}
                >
                  O ajusta duración / horario exacto
                </Text>
                <View style={styles.chipsWrap}>
                  {EXTRA_SHIFT_DURATION_PRESETS.map((p) => {
                    const active = extraShiftMinutes === p.minutes;
                    return (
                      <Pressable
                        key={p.label}
                        onPress={() => applyExtraDurationPreset(p.minutes)}
                        style={[
                          styles.presetChip,
                          {
                            backgroundColor: active
                              ? CALENDAR_COLORS.coralSoft
                              : theme.inputBg,
                            borderColor: active
                              ? CALENDAR_COLORS.coral
                              : theme.glassBorder,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.presetChipText,
                            {
                              color: active
                                ? CALENDAR_COLORS.coral
                                : theme.textPrimary,
                            },
                          ]}
                        >
                          {p.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={styles.timeInputsRow}>
                  <View style={styles.timeField}>
                    <Text
                      style={[styles.smallLabel, { color: theme.textSecondary }]}
                    >
                      Etiqueta
                    </Text>
                    <TextInput
                      value={extraTitle}
                      onChangeText={setExtraTitle}
                      placeholder="Turno Extra"
                      placeholderTextColor={theme.textMuted}
                      style={[
                        styles.textInput,
                        {
                          backgroundColor: theme.inputBg,
                          borderColor: theme.glassBorder,
                          color: theme.textPrimary,
                        },
                      ]}
                    />
                  </View>
                  <View style={styles.timeMiniField}>
                    <Text
                      style={[styles.smallLabel, { color: theme.textSecondary }]}
                    >
                      Inicio
                    </Text>
                    <TextInput
                      value={extraStartTime}
                      onChangeText={(val) => {
                        setExtraSlot('custom');
                        setExtraStartTime(val);
                      }}
                      placeholder="08:00"
                      placeholderTextColor={theme.textMuted}
                      style={[
                        styles.textInput,
                        styles.centerText,
                        {
                          backgroundColor: theme.inputBg,
                          borderColor: theme.glassBorder,
                          color: theme.textPrimary,
                        },
                      ]}
                    />
                  </View>
                  <View style={styles.timeMiniField}>
                    <Text
                      style={[styles.smallLabel, { color: theme.textSecondary }]}
                    >
                      Fin
                    </Text>
                    <TextInput
                      value={extraEndTime}
                      onChangeText={(val) => {
                        setExtraSlot('custom');
                        setExtraEndTime(val);
                      }}
                      placeholder="16:00"
                      placeholderTextColor={theme.textMuted}
                      style={[
                        styles.textInput,
                        styles.centerText,
                        {
                          backgroundColor: theme.inputBg,
                          borderColor: theme.glassBorder,
                          color: theme.textPrimary,
                        },
                      ]}
                    />
                  </View>
                </View>

                <View
                  style={[
                    styles.previewBox,
                    {
                      backgroundColor: CALENDAR_COLORS.coralSoft,
                      borderColor: CALENDAR_COLORS.coralBorder,
                    },
                  ]}
                >
                  <Zap size={15} color={CALENDAR_COLORS.coral} />
                  <View style={styles.previewTextCol}>
                    <Text
                      style={[
                        styles.previewHeadline,
                        { color: theme.textPrimary },
                      ]}
                    >
                      {extraStartTime}–{extraEndTime} ·{' '}
                      {formatExtraMinutesLabel(extraShiftMinutes)} extras
                    </Text>
                    <Text
                      style={[
                        styles.previewSub,
                        { color: CALENDAR_COLORS.coral },
                      ]}
                    >
                      Pago estimado: {formatClpAmount(extraShiftPayClp)}
                      {holiday ? ` · Feriado (${holiday.shortName})` : ''}
                    </Text>
                  </View>
                </View>
              </View>
            ) : null}

            {/* Nota / Motivo opcional */}
            <View style={styles.sectionBlock}>
              <Text
                style={[styles.sectionLabel, { color: theme.textSecondary }]}
              >
                Nota o motivo (opcional)
              </Text>
              <TextInput
                value={notes}
                onChangeText={setNotes}
                placeholder="Ej. Reemplazo compañero, cierre de turno..."
                placeholderTextColor={theme.textMuted}
                style={[
                  styles.textInput,
                  {
                    backgroundColor: theme.inputBg,
                    borderColor: theme.glassBorder,
                    color: theme.textPrimary,
                  },
                ]}
              />
            </View>
          </ScrollView>

          {/* Footer de acción */}
          <View style={[styles.footerRow, { borderTopColor: theme.divider }]}>
            <Pressable
              onPress={onClose}
              style={[
                styles.cancelBtn,
                {
                  backgroundColor: theme.pillBg,
                  borderColor: theme.glassBorder,
                },
              ]}
            >
              <Text
                style={[styles.cancelBtnText, { color: theme.textSecondary }]}
              >
                Cancelar
              </Text>
            </Pressable>

            <Pressable
              onPress={handleSave}
              disabled={!canSubmit}
              style={[
                styles.saveBtn,
                { backgroundColor: CALENDAR_COLORS.coral },
                !canSubmit && { opacity: 0.45 },
              ]}
            >
              <Plus size={15} color="#FFFFFF" strokeWidth={2.4} />
              <Text style={styles.saveBtnText} numberOfLines={1}>
                {mode === 'extend'
                  ? `Guardar extensión (${formatExtraMinutesLabel(extendMinutes)})`
                  : mode === 'swap'
                    ? 'Guardar cambio de turno'
                    : mode === 'double'
                      ? `Agregar doble turno (${formatExtraMinutesLabel(extraShiftMinutes)})`
                      : `Agregar turno extra (${formatExtraMinutesLabel(extraShiftMinutes)})`}
              </Text>
            </Pressable>
          </View>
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
    maxWidth: 560,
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
    minWidth: 0,
  },
  headerBadge: {
    width: 36,
    height: 36,
    borderRadius: radii.squircle,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTextCol: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 17,
    ...typography.cardTitle,
  },
  subtitle: {
    fontSize: 12,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollBody: {
    gap: spacing.md,
    paddingBottom: spacing.xs,
  },
  dateCard: {
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    gap: spacing.sm,
  },
  dateNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  dateArrowBtn: {
    width: 34,
    height: 34,
    borderRadius: radii.squircle,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateCenterCol: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  dateHeadline: {
    fontSize: 14,
    fontWeight: '700',
  },
  dateIsoInput: {
    fontSize: 11.5,
    fontWeight: '600',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: radii.pill,
    borderWidth: 1,
    textAlign: 'center',
    minWidth: 112,
  },
  dayStatusWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  statusChipText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  existingAdjustmentsList: {
    gap: 6,
    marginTop: 2,
  },
  existingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radii.squircle,
    borderWidth: 1,
  },
  existingTextCol: {
    flex: 1,
    minWidth: 0,
  },
  existingTitle: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  existingSub: {
    fontSize: 11,
  },
  revertMiniBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  revertMiniText: {
    fontSize: 11,
    fontWeight: '700',
  },
  modeBar: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: radii.md,
    borderWidth: 1,
    gap: 4,
  },
  modeBtn: {
    flex: 1,
    height: 34,
    borderRadius: radii.squircle,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  modeBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  sectionBlock: {
    gap: 8,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  smallLabel: {
    fontSize: 11,
    fontWeight: '600',
    marginBottom: 4,
  },
  dualRow: {
    flexDirection: 'row',
    gap: 8,
  },
  choicePill: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
  },
  choicePillText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  presetChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  presetChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  customHoursRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  customHoursLabel: {
    fontSize: 12,
    flex: 1,
  },
  hoursInput: {
    width: 78,
    height: 36,
    borderRadius: radii.squircle,
    borderWidth: 1,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '700',
  },
  slotPickerRow: {
    flexDirection: 'row',
    gap: 8,
  },
  slotOptionCard: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: radii.md,
    borderWidth: 1.5,
    alignItems: 'center',
    gap: 2,
  },
  slotOptionTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  slotOptionTime: {
    fontSize: 11,
    fontWeight: '600',
  },
  timeInputsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  timeField: {
    flex: 1.5,
  },
  timeMiniField: {
    flex: 0.85,
  },
  textInput: {
    height: 38,
    borderRadius: radii.squircle,
    borderWidth: 1,
    paddingHorizontal: 10,
    fontSize: 13,
    fontWeight: '500',
  },
  centerText: {
    textAlign: 'center',
    fontWeight: '700',
  },
  previewBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  previewTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  previewHeadline: {
    fontSize: 13,
    fontWeight: '700',
  },
  previewSub: {
    fontSize: 12,
    fontWeight: '600',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
  },
  cancelBtn: {
    height: 42,
    paddingHorizontal: 14,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  saveBtn: {
    flex: 1,
    height: 42,
    borderRadius: radii.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
