import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Keyboard,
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
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type {
  UniversityCourseRecord,
  UniversityEvaluationRecord,
  UniversityEvaluationStatus,
} from '@organiza/shared/schema';
import {
  Bell,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Trash2,
  X,
} from '../../components/icons';
import { LiquidGlassCard } from '../../components/glass/LiquidGlassCard';
import { MacIconBadge } from '../../components/glass/MacIconBadge';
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
import { getTodayDateKey } from '../../db/client';
import {
  MONTHS_TITLE_ES,
  UNIVERSITY_STATUS_ORDER,
  WEEKDAYS_SHORT_ES,
  addDaysKey,
  buildCalendarMonthGrid,
  diffDateKeys,
  formatEvaluationRangeNotion,
  formatMediumDateEs,
  formatShortDateEs,
  isValidDateKey,
  normalizeTimeHHmm,
  resolveCoursePalette,
  resolveStatusVisuals,
} from './universityUtils';

export interface UniversityEvaluationSavePayload {
  courseId: string;
  title: string;
  status: UniversityEvaluationStatus;
  startDate: string;
  endDate: string;
  reminderEnabled: boolean;
  reminderTime: string;
  notifyLastDayEvening: boolean;
  notes: string;
}

export interface UniversityEvaluationModalProps {
  visible: boolean;
  courses: UniversityCourseRecord[];
  evaluation?: UniversityEvaluationRecord | null;
  defaultCourseId?: string | null;
  defaultDateKey?: string | null;
  onClose: () => void;
  onSave: (payload: UniversityEvaluationSavePayload) => void;
  onDelete?: (evaluationId: string) => void;
}

type DatePickerTarget = 'start' | 'end' | null;

const TITLE_QUICK_CHIPS = [
  'Ejercicio 1',
  'Cátedra 1',
  'Ejercicio 2',
  'Cátedra 2',
  'Examen',
  'Informe',
] as const;

const REMINDER_TIME_PRESETS = ['08:00', '09:00', '10:00', '12:00', '18:00'] as const;

const DURATION_PRESETS: Array<{ label: string; deltaDays: number }> = [
  { label: '1 día', deltaDays: 0 },
  { label: '+4 días', deltaDays: 4 },
  { label: '+6 días', deltaDays: 6 },
  { label: '+14 días', deltaDays: 14 },
];

function parseDateKeyYearMonth(dateKey: string): {
  year: number;
  month: number;
} {
  if (isValidDateKey(dateKey)) {
    const [yStr, mStr] = dateKey.split('-');
    return {
      year: Number(yStr) || new Date().getFullYear(),
      month: Math.max(0, Math.min(11, (Number(mStr) || 1) - 1)),
    };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}

function webInteractiveStyle(): ViewStyle | undefined {
  return Platform.OS === 'web'
    ? ({ cursor: 'pointer', userSelect: 'none' } as unknown as ViewStyle)
    : undefined;
}

export const UniversityEvaluationModal: React.FC<
  UniversityEvaluationModalProps
> = ({
  visible,
  courses,
  evaluation,
  defaultCourseId,
  defaultDateKey,
  onClose,
  onSave,
  onDelete,
}) => {
  const { theme, isDark } = useTheme();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isEditing = Boolean(evaluation);
  const isVeryNarrow = windowWidth < 330;
  const todayKey = getTodayDateKey();

  const topBackdropPad = Math.max(insets.top + 8, spacing.md);
  const bottomBackdropPad = Math.max(
    insets.bottom + 8,
    Platform.OS === 'ios' ? spacing.xl : spacing.lg
  );
  const availableViewportHeight = Math.max(
    320,
    windowHeight - topBackdropPad - bottomBackdropPad - 12
  );
  const sheetMaxHeight = Math.min(
    Math.round(windowHeight * 0.9),
    availableViewportHeight
  );
  // Reserva segura para header (~52) + footer (~58) + paddings/gaps (~66)
  const scrollMaxHeight = Math.max(150, sheetMaxHeight - 182);

  const [courseId, setCourseId] = useState('');
  const [title, setTitle] = useState('');
  const [status, setStatus] = useState<UniversityEvaluationStatus>('pending');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [reminderTime, setReminderTime] = useState('09:00');
  const [notifyLastDayEvening, setNotifyLastDayEvening] = useState(true);
  const [notes, setNotes] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [titleFocused, setTitleFocused] = useState(false);

  // Selector de fechas inline fluido (sin popups nativos del navegador que disparan focus/sync)
  const [activeDateTarget, setActiveDateTarget] =
    useState<DatePickerTarget>(null);
  const initialYM = parseDateKeyYearMonth(todayKey);
  const [pickerYear, setPickerYear] = useState(initialYM.year);
  const [pickerMonth, setPickerMonth] = useState(initialYM.month);

  // Evita reinicializar el borrador cuando ocurren sincronizaciones en segundo plano
  // o cambia la referencia del arreglo `courses` mientras el modal está abierto.
  const initSessionKeyRef = useRef<string | null>(null);
  const coursesRef = useRef(courses);
  coursesRef.current = courses;
  const scrollViewRef = useRef<ScrollView | null>(null);
  const dateSectionYRef = useRef(0);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (scrollTimerRef.current) {
        clearTimeout(scrollTimerRef.current);
        scrollTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!visible) {
      initSessionKeyRef.current = null;
      setActiveDateTarget(null);
      setTitleFocused(false);
      return;
    }

    const sessionKey = evaluation
      ? `edit:${evaluation.id}`
      : `new:${defaultCourseId ?? ''}:${defaultDateKey ?? ''}`;
    if (initSessionKeyRef.current === sessionKey) {
      return;
    }
    initSessionKeyRef.current = sessionKey;

    setErrorMsg(null);
    setConfirmDelete(false);
    setActiveDateTarget(null);

    if (evaluation) {
      const nextStart = evaluation.startDate;
      const nextEnd =
        evaluation.endDate >= nextStart ? evaluation.endDate : nextStart;
      setCourseId(evaluation.courseId);
      setTitle(evaluation.title);
      setStatus(evaluation.status);
      setStartDate(nextStart);
      setEndDate(nextEnd);
      setReminderEnabled(Boolean(evaluation.reminderEnabled));
      setReminderTime(evaluation.reminderTime || '09:00');
      setNotifyLastDayEvening(Boolean(evaluation.notifyLastDayEvening));
      setNotes(evaluation.notes ?? '');

      const ym = parseDateKeyYearMonth(nextStart);
      setPickerYear(ym.year);
      setPickerMonth(ym.month);
    } else {
      const baseDate =
        defaultDateKey && isValidDateKey(defaultDateKey)
          ? defaultDateKey
          : getTodayDateKey();
      setCourseId(defaultCourseId || coursesRef.current[0]?.id || '');
      setTitle('');
      setStatus('pending');
      setStartDate(baseDate);
      setEndDate(addDaysKey(baseDate, 4));
      setReminderEnabled(true);
      setReminderTime('09:00');
      setNotifyLastDayEvening(true);
      setNotes('');

      const ym = parseDateKeyYearMonth(baseDate);
      setPickerYear(ym.year);
      setPickerMonth(ym.month);
    }
  }, [visible, evaluation, defaultCourseId, defaultDateKey]);

  // Fallback seguro: si el catálogo de ramos llega después de abrir el modal
  // sin ramo seleccionado, asigna solo `courseId` sin tocar ningún otro campo.
  useEffect(() => {
    if (!visible || courseId || courses.length === 0) return;
    setCourseId(defaultCourseId || courses[0]?.id || '');
  }, [visible, courseId, defaultCourseId, courses]);

  const syncPickerMonthToDate = (dateKey: string) => {
    const ym = parseDateKeyYearMonth(dateKey);
    setPickerYear(ym.year);
    setPickerMonth(ym.month);
  };

  const handleToggleDatePicker = (target: 'start' | 'end') => {
    Keyboard.dismiss();
    if (errorMsg) setErrorMsg(null);

    if (activeDateTarget === target) {
      setActiveDateTarget(null);
      return;
    }

    const anchorKey = target === 'start' ? startDate : endDate || startDate;
    syncPickerMonthToDate(anchorKey || todayKey);
    setActiveDateTarget(target);

    // Desliza suavemente la sección de fechas para dejar visible el calendario inline
    if (scrollTimerRef.current) {
      clearTimeout(scrollTimerRef.current);
    }
    scrollTimerRef.current = setTimeout(() => {
      scrollTimerRef.current = null;
      if (dateSectionYRef.current > 0) {
        scrollViewRef.current?.scrollTo({
          y: Math.max(0, dateSectionYRef.current - 12),
          animated: true,
        });
      }
    }, 50);
  };

  const handlePickCalendarDay = (pickedKey: string) => {
    if (errorMsg) setErrorMsg(null);
    syncPickerMonthToDate(pickedKey);

    if (activeDateTarget === 'start') {
      setStartDate(pickedKey);
      if (!isValidDateKey(endDate) || endDate < pickedKey) {
        setEndDate(pickedKey);
      }
      // Flujo continuo de 2 toques: tras elegir inicio pasa automáticamente a término
      setActiveDateTarget('end');
      return;
    }

    if (isValidDateKey(startDate) && pickedKey < startDate) {
      // Si toca una fecha anterior al inicio, reancla el rango sin errores bruscos
      setStartDate(pickedKey);
      setEndDate(pickedKey);
      setActiveDateTarget('end');
      return;
    }

    setEndDate(pickedKey);
    setActiveDateTarget(null);
  };

  const handlePrevMonth = () => {
    if (pickerMonth === 0) {
      setPickerYear((y) => y - 1);
      setPickerMonth(11);
    } else {
      setPickerMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (pickerMonth === 11) {
      setPickerYear((y) => y + 1);
      setPickerMonth(0);
    } else {
      setPickerMonth((m) => m + 1);
    }
  };

  const handleJumpTodayInPicker = () => {
    const todayYm = parseDateKeyYearMonth(todayKey);
    const alreadyOnTodayMonth =
      pickerYear === todayYm.year && pickerMonth === todayYm.month;
    setPickerYear(todayYm.year);
    setPickerMonth(todayYm.month);
    if (alreadyOnTodayMonth && activeDateTarget) {
      handlePickCalendarDay(todayKey);
    }
  };

  const handleApplyDuration = (deltaDays: number) => {
    const base = isValidDateKey(startDate) ? startDate : getTodayDateKey();
    const nextEnd = addDaysKey(base, deltaDays);
    setStartDate(base);
    setEndDate(nextEnd);
    setActiveDateTarget(null);
    if (errorMsg) setErrorMsg(null);
  };

  const handleSubmit = () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setErrorMsg('Escribe el nombre de la evaluación (ej. Examen, Cátedra 1).');
      return;
    }
    if (!courseId) {
      setErrorMsg('Selecciona un ramo para esta evaluación.');
      return;
    }
    if (!isValidDateKey(startDate)) {
      setErrorMsg('Selecciona una fecha de inicio válida.');
      return;
    }
    if (!isValidDateKey(endDate)) {
      setErrorMsg('Selecciona una fecha de término válida.');
      return;
    }
    if (endDate < startDate) {
      setErrorMsg('La fecha de término debe ser igual o posterior a la de inicio.');
      return;
    }

    let normalizedTime = '09:00';
    if (reminderEnabled) {
      const parsedTime = normalizeTimeHHmm(reminderTime);
      if (!parsedTime) {
        setErrorMsg('Hora de aviso inválida. Usa formato HH:mm (ej. 09:00).');
        return;
      }
      normalizedTime = parsedTime;
    } else {
      normalizedTime = normalizeTimeHHmm(reminderTime) || '09:00';
    }

    onSave({
      courseId,
      title: cleanTitle,
      status,
      startDate: startDate.trim(),
      endDate: endDate.trim(),
      reminderEnabled,
      reminderTime: normalizedTime,
      notifyLastDayEvening,
      notes: notes.trim(),
    });
    onClose();
  };

  const validPreviewDates =
    isValidDateKey(startDate) &&
    isValidDateKey(endDate) &&
    endDate >= startDate;

  const currentDurationDays = validPreviewDates
    ? diffDateKeys(endDate, startDate)
    : null;

  const calendarWeeks = useMemo(() => {
    const cells = buildCalendarMonthGrid(pickerYear, pickerMonth);
    const rows: Array<typeof cells> = [];
    for (let i = 0; i < cells.length; i += 7) {
      rows.push(cells.slice(i, i + 7));
    }
    return rows;
  }, [pickerYear, pickerMonth]);

  const renderDateButton = (
    target: 'start' | 'end',
    label: string,
    value: string
  ) => {
    const isActive = activeDateTarget === target;
    const isTodayValue = value === todayKey;
    const displayText = isValidDateKey(value)
      ? isTodayValue
        ? `Hoy · ${formatShortDateEs(value)}`
        : formatMediumDateEs(value)
      : 'Seleccionar';

    return (
      <View style={styles.dateCol}>
        <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
          {label}
        </Text>
        <Pressable
          onPress={() => handleToggleDatePicker(target)}
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${displayText}`}
          accessibilityState={{ expanded: isActive, selected: isActive }}
          style={({ pressed }) => [
            styles.dateTriggerBtn,
            {
              backgroundColor: isActive
                ? theme.accentPrimarySoft
                : theme.inputBg,
              borderColor: isActive ? theme.accentPrimary : theme.glassBorder,
              borderWidth: isActive ? 1.5 : 1,
            },
            webInteractiveStyle(),
            pressed && { opacity: 0.85 },
          ]}
        >
          <Calendar
            size={14}
            color={isActive ? theme.accentPrimaryLink : theme.textSecondary}
            strokeWidth={iconMetrics.strokeWidth}
          />
          <Text
            style={[
              styles.dateTriggerText,
              {
                color: isActive
                  ? theme.accentPrimaryLink
                  : isValidDateKey(value)
                    ? theme.textPrimary
                    : theme.textMuted,
              },
            ]}
            numberOfLines={1}
          >
            {displayText}
          </Text>
        </Pressable>
      </View>
    );
  };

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
            paddingTop: topBackdropPad,
            paddingBottom: bottomBackdropPad,
            backgroundColor: isDark
              ? 'rgba(5, 7, 10, 0.74)'
              : 'rgba(15, 17, 21, 0.30)',
          },
          webModalBackdropSafeStyle,
        ]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <LiquidGlassCard
          variant="floating"
          intensity={85}
          style={[styles.sheetContainer, { maxHeight: sheetMaxHeight }]}
          contentStyle={styles.sheetContent}
        >
          <View style={styles.headerRow}>
            <View style={styles.headerLeft}>
              <MacIconBadge
                icon={Calendar}
                module="reminders"
                containerSize={36}
                size={18}
              />
              <View style={styles.headerTitleCol}>
                <Text style={[styles.sheetTitle, { color: theme.textPrimary }]}>
                  {isEditing ? 'Editar Evaluación' : 'Nueva Evaluación'}
                </Text>
                <Text
                  style={[styles.sheetSubtitle, { color: theme.textSecondary }]}
                  numberOfLines={1}
                >
                  Aviso diario automático mientras esté en fecha
                </Text>
              </View>
            </View>
            <Pressable
              onPress={onClose}
              style={[
                styles.closeButton,
                { backgroundColor: theme.pillBg },
                webInteractiveStyle(),
              ]}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Cerrar"
            >
              <X
                size={18}
                color={theme.textSecondary}
                strokeWidth={iconMetrics.strokeWidth}
              />
            </Pressable>
          </View>

          <ScrollView
            ref={scrollViewRef}
            style={[
              styles.formScrollView,
              { maxHeight: scrollMaxHeight },
              webVerticalScrollStyle,
            ]}
            showsVerticalScrollIndicator
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
            contentContainerStyle={styles.formBody}
          >
            {/* Selector de Ramo */}
            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
                Ramo
              </Text>
              <View style={styles.chipWrap}>
                {courses.map((course) => {
                  const selected = course.id === courseId;
                  const pal = resolveCoursePalette(course.color, isDark);
                  return (
                    <Pressable
                      key={course.id}
                      onPress={() => {
                        setCourseId(course.id);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      style={[
                        styles.courseChip,
                        {
                          backgroundColor: pal.pillBg,
                          borderColor: selected ? pal.swatch : pal.columnBorder,
                          borderWidth: selected ? 2 : 1,
                          opacity: selected ? 1 : 0.72,
                        },
                        webInteractiveStyle(),
                      ]}
                    >
                      <Text
                        style={[styles.courseChipText, { color: pal.pillText }]}
                        numberOfLines={1}
                      >
                        {course.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Título + sugerencias rápidas */}
            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
                Evaluación
              </Text>
              <View
                style={[
                  styles.titleInputWrap,
                  {
                    backgroundColor: theme.inputBg,
                    borderColor: titleFocused
                      ? theme.accentPrimaryBorder
                      : theme.glassBorder,
                  },
                ]}
              >
                <TextInput
                  value={title}
                  onChangeText={(val) => {
                    setTitle(val);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  onFocus={() => setTitleFocused(true)}
                  onBlur={() => setTitleFocused(false)}
                  placeholder="Ej. Cátedra 1, Ejercicio 2, Examen..."
                  placeholderTextColor={theme.textMuted}
                  returnKeyType="done"
                  style={[
                    styles.titleInputInner,
                    {
                      color: theme.textPrimary,
                      fontSize: Platform.OS === 'web' ? 16 : 14,
                    },
                  ]}
                />
                {title.length > 0 ? (
                  <Pressable
                    onPress={() => {
                      setTitle('');
                      if (errorMsg) setErrorMsg(null);
                    }}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Limpiar nombre"
                    style={[
                      styles.clearInputBtn,
                      { backgroundColor: theme.pillBg },
                      webInteractiveStyle(),
                    ]}
                  >
                    <X size={13} color={theme.textSecondary} strokeWidth={2.2} />
                  </Pressable>
                ) : null}
              </View>
              {!isEditing ? (
                <View style={styles.quickTitleRow}>
                  {TITLE_QUICK_CHIPS.map((preset) => (
                    <Pressable
                      key={preset}
                      onPress={() => {
                        setTitle(preset);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      style={[
                        styles.quickPresetPill,
                        {
                          backgroundColor:
                            title === preset
                              ? theme.accentPrimarySoft
                              : theme.pillBg,
                          borderColor:
                            title === preset
                              ? theme.accentPrimaryBorder
                              : theme.glassBorder,
                        },
                        webInteractiveStyle(),
                      ]}
                    >
                      <Text
                        style={[
                          styles.quickPresetText,
                          {
                            color:
                              title === preset
                                ? theme.accentPrimaryLink
                                : theme.textSecondary,
                          },
                        ]}
                      >
                        {preset}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>

            {/* Estado (3 estados: Pendiente / En proceso / Completado) */}
            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
                Estado
              </Text>
              <View style={styles.statusGroup}>
                {UNIVERSITY_STATUS_ORDER.map((stKey) => {
                  const vis = resolveStatusVisuals(stKey, isDark);
                  const selected = status === stKey;
                  return (
                    <Pressable
                      key={stKey}
                      onPress={() => setStatus(stKey)}
                      style={[
                        styles.statusOption,
                        {
                          backgroundColor: selected ? vis.bg : theme.pillBg,
                          borderColor: selected
                            ? vis.dotColor
                            : theme.glassBorder,
                          borderWidth: selected ? 1.5 : 1,
                        },
                        webInteractiveStyle(),
                      ]}
                    >
                      <View
                        style={[
                          styles.statusDot,
                          { backgroundColor: vis.dotColor },
                        ]}
                      />
                      <Text
                        style={[
                          styles.statusOptionText,
                          { color: selected ? vis.text : theme.textSecondary },
                        ]}
                      >
                        {vis.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Ventana de fechas inicio -> término con calendario integrado fluido */}
            <View
              style={styles.fieldGroup}
              onLayout={(e) => {
                dateSectionYRef.current = e.nativeEvent.layout.y;
              }}
            >
              <View
                style={[
                  styles.dateGrid,
                  isVeryNarrow && styles.dateGridStacked,
                ]}
              >
                {renderDateButton('start', 'Fecha inicio', startDate)}
                {renderDateButton('end', 'Fecha término', endDate)}
              </View>

              {activeDateTarget !== null ? (
                <View
                  style={[
                    styles.inlineCalendarBox,
                    {
                      backgroundColor: theme.inputBg,
                      borderColor: theme.accentPrimaryBorder,
                    },
                  ]}
                >
                  <View style={styles.inlineCalTopRow}>
                    <View
                      style={[
                        styles.inlineCalStepPill,
                        { backgroundColor: theme.accentPrimarySoft },
                      ]}
                    >
                      <Text
                        style={[
                          styles.inlineCalStepText,
                          { color: theme.accentPrimaryLink },
                        ]}
                      >
                        {activeDateTarget === 'start'
                          ? 'Elige fecha de inicio'
                          : 'Elige fecha de término'}
                      </Text>
                    </View>

                    <View style={styles.inlineCalTopActions}>
                      <Pressable
                        onPress={handleJumpTodayInPicker}
                        style={({ pressed }) => [
                          styles.inlineCalMiniBtn,
                          {
                            backgroundColor: theme.pillBg,
                            borderColor: theme.glassBorder,
                          },
                          webInteractiveStyle(),
                          pressed && { opacity: 0.75 },
                        ]}
                      >
                        <Text
                          style={[
                            styles.inlineCalMiniBtnText,
                            { color: theme.textPrimary },
                          ]}
                        >
                          Hoy
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => setActiveDateTarget(null)}
                        style={({ pressed }) => [
                          styles.inlineCalMiniBtn,
                          {
                            backgroundColor: theme.accentPrimarySoft,
                            borderColor: theme.accentPrimaryBorder,
                          },
                          webInteractiveStyle(),
                          pressed && { opacity: 0.75 },
                        ]}
                      >
                        <Text
                          style={[
                            styles.inlineCalMiniBtnText,
                            { color: theme.accentPrimaryLink },
                          ]}
                        >
                          Listo
                        </Text>
                      </Pressable>
                    </View>
                  </View>

                  <View style={styles.inlineCalMonthRow}>
                    <Pressable
                      onPress={handlePrevMonth}
                      accessibilityRole="button"
                      accessibilityLabel="Mes anterior"
                      style={({ pressed }) => [
                        styles.inlineCalNavBtn,
                        {
                          backgroundColor: theme.pillBg,
                          borderColor: theme.glassBorder,
                        },
                        webInteractiveStyle(),
                        pressed && { opacity: 0.72 },
                      ]}
                    >
                      <ChevronLeft
                        size={14}
                        color={theme.textPrimary}
                        strokeWidth={2.2}
                      />
                    </Pressable>

                    <Text
                      style={[
                        styles.inlineCalMonthLabel,
                        { color: theme.textPrimary },
                      ]}
                    >
                      {MONTHS_TITLE_ES[pickerMonth]} {pickerYear}
                    </Text>

                    <Pressable
                      onPress={handleNextMonth}
                      accessibilityRole="button"
                      accessibilityLabel="Mes siguiente"
                      style={({ pressed }) => [
                        styles.inlineCalNavBtn,
                        {
                          backgroundColor: theme.pillBg,
                          borderColor: theme.glassBorder,
                        },
                        webInteractiveStyle(),
                        pressed && { opacity: 0.72 },
                      ]}
                    >
                      <ChevronRight
                        size={14}
                        color={theme.textPrimary}
                        strokeWidth={2.2}
                      />
                    </Pressable>
                  </View>

                  <View style={styles.inlineCalWeekdaysRow}>
                    {WEEKDAYS_SHORT_ES.map((dayLabel) => (
                      <Text
                        key={dayLabel}
                        style={[
                          styles.inlineCalWeekdayText,
                          { color: theme.textMuted },
                        ]}
                      >
                        {dayLabel}
                      </Text>
                    ))}
                  </View>

                  <View style={styles.inlineCalGrid}>
                    {calendarWeeks.map((week, wIdx) => (
                      <View
                        key={week[0]?.dateKey ?? wIdx}
                        style={styles.inlineCalWeekRow}
                      >
                        {week.map((cell) => {
                          const isStart =
                            isValidDateKey(startDate) &&
                            cell.dateKey === startDate;
                          const isEnd =
                            isValidDateKey(endDate) && cell.dateKey === endDate;
                          const isSelectedEdge = isStart || isEnd;
                          const isInRange =
                            validPreviewDates &&
                            cell.dateKey > startDate &&
                            cell.dateKey < endDate;
                          const isToday = cell.dateKey === todayKey;

                          return (
                            <Pressable
                              key={cell.dateKey}
                              onPress={() => handlePickCalendarDay(cell.dateKey)}
                              accessibilityRole="button"
                              accessibilityLabel={formatMediumDateEs(cell.dateKey)}
                              accessibilityState={{ selected: isSelectedEdge }}
                              style={({ pressed }) => [
                                styles.inlineCalDayCell,
                                isInRange && {
                                  backgroundColor: theme.accentPrimarySoft,
                                },
                                isStart &&
                                  validPreviewDates &&
                                  endDate > startDate && {
                                    backgroundColor: theme.accentPrimarySoft,
                                    borderTopLeftRadius: 10,
                                    borderBottomLeftRadius: 10,
                                  },
                                isEnd &&
                                  validPreviewDates &&
                                  endDate > startDate && {
                                    backgroundColor: theme.accentPrimarySoft,
                                    borderTopRightRadius: 10,
                                    borderBottomRightRadius: 10,
                                  },
                                webInteractiveStyle(),
                                pressed && { opacity: 0.75 },
                              ]}
                            >
                              <View
                                style={[
                                  styles.inlineCalDayPill,
                                  isSelectedEdge && {
                                    backgroundColor: theme.accentPrimary,
                                  },
                                  !isSelectedEdge &&
                                    isToday && {
                                      borderWidth: 1.5,
                                      borderColor: theme.accentPrimaryBorder,
                                    },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.inlineCalDayText,
                                    {
                                      color: isSelectedEdge
                                        ? theme.accentPrimaryText
                                        : isInRange || isToday
                                          ? theme.accentPrimaryLink
                                          : cell.inCurrentMonth
                                            ? theme.textPrimary
                                            : theme.textMuted,
                                      opacity:
                                        !cell.inCurrentMonth &&
                                        !isSelectedEdge &&
                                        !isInRange
                                          ? 0.45
                                          : 1,
                                    },
                                  ]}
                                >
                                  {cell.dayNumber}
                                </Text>
                              </View>
                            </Pressable>
                          );
                        })}
                      </View>
                    ))}
                  </View>
                </View>
              ) : null}

              <View style={styles.quickTitleRow}>
                {DURATION_PRESETS.map((dur) => {
                  const isActiveDur = currentDurationDays === dur.deltaDays;
                  return (
                    <Pressable
                      key={dur.label}
                      onPress={() => handleApplyDuration(dur.deltaDays)}
                      style={[
                        styles.quickPresetPill,
                        {
                          backgroundColor: isActiveDur
                            ? theme.accentPrimarySoft
                            : theme.pillBg,
                          borderColor: isActiveDur
                            ? theme.accentPrimaryBorder
                            : theme.glassBorder,
                        },
                        webInteractiveStyle(),
                      ]}
                    >
                      <Text
                        style={[
                          styles.quickPresetText,
                          {
                            color: isActiveDur
                              ? theme.accentPrimaryLink
                              : theme.textSecondary,
                          },
                        ]}
                      >
                        {dur.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {validPreviewDates ? (
                <View
                  style={[
                    styles.rangePreviewPill,
                    {
                      backgroundColor: theme.accentPrimarySoft,
                      borderColor: theme.accentPrimaryBorder,
                    },
                  ]}
                >
                  <Calendar
                    size={13}
                    color={theme.accentPrimaryLink}
                    strokeWidth={2}
                  />
                  <Text
                    style={[
                      styles.rangePreview,
                      { color: theme.accentPrimaryLink },
                    ]}
                  >
                    {formatEvaluationRangeNotion(startDate, endDate, false)}
                  </Text>
                  <Text
                    style={[
                      styles.rangePreviewDays,
                      { color: theme.textSecondary },
                    ]}
                  >
                    ·{' '}
                    {currentDurationDays === 0
                      ? '1 día'
                      : `${(currentDurationDays ?? 0) + 1} días`}
                  </Text>
                </View>
              ) : null}
            </View>

            {/* Bloque de Notificaciones diarias (09:00 AM por defecto + refuerzo último día) */}
            <View
              style={[
                styles.notifBox,
                {
                  backgroundColor: theme.inputBg,
                  borderColor: theme.glassBorder,
                },
              ]}
            >
              <View style={styles.switchRow}>
                <View style={styles.switchLabelWrap}>
                  <Bell
                    size={15}
                    color={
                      reminderEnabled
                        ? theme.accentPrimaryLink
                        : theme.textMuted
                    }
                    strokeWidth={2}
                  />
                  <View style={styles.switchTexts}>
                    <Text
                      style={[styles.switchTitle, { color: theme.textPrimary }]}
                    >
                      Notificación diaria en fecha
                    </Text>
                    <Text
                      style={[
                        styles.switchSub,
                        { color: theme.textSecondary },
                      ]}
                    >
                      Se detiene automáticamente al marcar Completado
                    </Text>
                  </View>
                </View>
                <Switch
                  value={reminderEnabled}
                  onValueChange={setReminderEnabled}
                  trackColor={{
                    false: theme.pillBg,
                    true: theme.accentPrimary,
                  }}
                  thumbColor="#FFFFFF"
                />
              </View>

              {reminderEnabled ? (
                <>
                  <View style={styles.timeRow}>
                    <Text
                      style={[
                        styles.fieldLabel,
                        { color: theme.textSecondary },
                      ]}
                    >
                      Hora diaria
                    </Text>
                    <View style={styles.timePresetsRow}>
                      {REMINDER_TIME_PRESETS.map((hhmm) => {
                        const active = reminderTime === hhmm;
                        return (
                          <Pressable
                            key={hhmm}
                            onPress={() => {
                              setReminderTime(hhmm);
                              if (errorMsg) setErrorMsg(null);
                            }}
                            style={[
                              styles.timeChip,
                              {
                                backgroundColor: active
                                  ? theme.accentPrimarySoft
                                  : theme.pillBg,
                                borderColor: active
                                  ? theme.accentPrimaryBorder
                                  : theme.glassBorder,
                              },
                              webInteractiveStyle(),
                            ]}
                          >
                            <Text
                              style={[
                                styles.timeChipText,
                                {
                                  color: active
                                    ? theme.accentPrimaryLink
                                    : theme.textSecondary,
                                },
                              ]}
                            >
                              {hhmm}
                            </Text>
                          </Pressable>
                        );
                      })}
                      <TextInput
                        value={reminderTime}
                        onChangeText={(val) => {
                          setReminderTime(val);
                          if (errorMsg) setErrorMsg(null);
                        }}
                        placeholder="09:00"
                        placeholderTextColor={theme.textMuted}
                        keyboardType="numbers-and-punctuation"
                        maxLength={5}
                        style={[
                          styles.timeCustomInput,
                          {
                            backgroundColor: theme.card,
                            borderColor: theme.glassBorder,
                            color: theme.textPrimary,
                            width: Platform.OS === 'web' ? 78 : 68,
                            height: Platform.OS === 'web' ? 34 : 30,
                            fontSize: Platform.OS === 'web' ? 16 : 12,
                          },
                        ]}
                      />
                    </View>
                  </View>

                  <View
                    style={[
                      styles.switchRow,
                      styles.eveningDivider,
                      { borderTopColor: theme.divider },
                    ]}
                  >
                    <View style={styles.switchTexts}>
                      <Text
                        style={[
                          styles.switchTitle,
                          { color: theme.textPrimary },
                        ]}
                      >
                        Refuerzo el último día (18:00)
                      </Text>
                      <Text
                        style={[
                          styles.switchSub,
                          { color: theme.textSecondary },
                        ]}
                      >
                        Aviso extra en la tarde si aún no la completas
                      </Text>
                    </View>
                    <Switch
                      value={notifyLastDayEvening}
                      onValueChange={setNotifyLastDayEvening}
                      trackColor={{
                        false: theme.pillBg,
                        true: theme.accentPrimary,
                      }}
                      thumbColor="#FFFFFF"
                    />
                  </View>

                  {validPreviewDates ? (
                    <Text
                      style={[
                        styles.notifSummary,
                        { color: theme.textSecondary },
                      ]}
                    >
                      {status === 'completed'
                        ? 'Estado Completado: no se enviarán notificaciones.'
                        : `Te avisaremos cada día a las ${normalizeTimeHHmm(reminderTime) || '09:00'} desde el ${formatShortDateEs(startDate)} hasta el ${formatShortDateEs(endDate)}.`}
                    </Text>
                  ) : null}
                </>
              ) : null}
            </View>

            {/* Notas opcionales */}
            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
                Notas opcionales (temario, ponderación, link)
              </Text>
              <TextInput
                value={notes}
                onChangeText={setNotes}
                placeholder="Ej. Ponderación 25% · Unidades 1 y 2..."
                placeholderTextColor={theme.textMuted}
                multiline
                numberOfLines={2}
                style={[
                  styles.notesInput,
                  {
                    backgroundColor: theme.inputBg,
                    borderColor: theme.glassBorder,
                    color: theme.textPrimary,
                    fontSize: Platform.OS === 'web' ? 16 : 13,
                  },
                ]}
              />
            </View>
          </ScrollView>

          {/* Error siempre visible sobre el footer */}
          {errorMsg ? (
            <View
              style={[
                styles.errorBanner,
                {
                  backgroundColor: theme.dangerSoft,
                  borderColor: theme.accentPrimaryBorder,
                },
              ]}
            >
              <Text style={[styles.errorText, { color: theme.danger }]}>
                {errorMsg}
              </Text>
            </View>
          ) : null}

          <View style={[styles.footerRow, { borderTopColor: theme.divider }]}>
            {isEditing && evaluation && onDelete ? (
              <Pressable
                onPress={() => {
                  if (!confirmDelete) {
                    setConfirmDelete(true);
                    return;
                  }
                  onDelete(evaluation.id);
                  onClose();
                }}
                style={({ pressed }) => [
                  styles.deleteBtn,
                  {
                    backgroundColor: theme.dangerSoft,
                    borderColor: confirmDelete
                      ? theme.danger
                      : theme.glassBorder,
                  },
                  webInteractiveStyle(),
                  pressed && { opacity: 0.8 },
                ]}
              >
                <Trash2 size={14} color={theme.danger} strokeWidth={2} />
                <Text
                  style={[styles.deleteBtnText, { color: theme.danger }]}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                >
                  {confirmDelete ? 'Confirmar' : 'Eliminar'}
                </Text>
              </Pressable>
            ) : (
              <View />
            )}

            <View style={styles.footerRight}>
              <Pressable
                onPress={onClose}
                style={[
                  styles.cancelBtn,
                  {
                    backgroundColor: theme.pillBg,
                    borderColor: theme.glassBorder,
                  },
                  webInteractiveStyle(),
                ]}
              >
                <Text
                  style={[styles.cancelBtnText, { color: theme.textSecondary }]}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                >
                  Cancelar
                </Text>
              </Pressable>
              <Pressable
                onPress={handleSubmit}
                style={({ pressed }) => [
                  styles.saveBtn,
                  { backgroundColor: theme.accentPrimary },
                  webInteractiveStyle(),
                  pressed && { opacity: 0.88 },
                ]}
              >
                <Text
                  style={[
                    styles.saveBtnText,
                    { color: theme.accentPrimaryText },
                  ]}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                >
                  {isEditing ? 'Guardar' : 'Crear'}
                </Text>
              </Pressable>
            </View>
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
  sheetContainer: {
    width: '100%',
    maxWidth: 540,
    alignSelf: 'center',
    borderRadius: radii.xl,
    maxHeight: '90%',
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
    flexShrink: 0,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
    minWidth: 0,
  },
  headerTitleCol: {
    flex: 1,
    minWidth: 0,
  },
  sheetTitle: {
    fontSize: 16,
    ...typography.cardTitle,
  },
  sheetSubtitle: {
    fontSize: 12,
    ...typography.caption,
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  formScrollView: {
    flexShrink: 1,
    minHeight: 0,
  },
  formBody: {
    gap: spacing.md,
    paddingBottom: spacing.sm,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  courseChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    maxWidth: '100%',
    minWidth: 0,
    overflow: 'hidden',
  },
  courseChipText: {
    fontSize: 12,
    fontWeight: '700',
    flexShrink: 1,
    minWidth: 0,
  },
  titleInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radii.md,
    paddingLeft: spacing.md,
    paddingRight: 8,
    height: 44,
    gap: 6,
  },
  titleInputInner: {
    flex: 1,
    minWidth: 0,
    height: '100%',
  },
  clearInputBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  dateTriggerBtn: {
    borderRadius: radii.md,
    paddingHorizontal: 12,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  dateTriggerText: {
    flex: 1,
    minWidth: 0,
    fontSize: 13.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  inlineCalendarBox: {
    borderWidth: 1,
    borderRadius: radii.md,
    padding: 10,
    gap: 8,
    marginTop: 2,
  },
  inlineCalTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  inlineCalStepPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  inlineCalStepText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  inlineCalTopActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  inlineCalMiniBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  inlineCalMiniBtnText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  inlineCalMonthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  inlineCalNavBtn: {
    width: 28,
    height: 28,
    borderRadius: radii.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  inlineCalMonthLabel: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  inlineCalWeekdaysRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  inlineCalWeekdayText: {
    flex: 1,
    textAlign: 'center',
    fontSize: 10.5,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  inlineCalGrid: {
    gap: 3,
  },
  inlineCalWeekRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  inlineCalDayCell: {
    flex: 1,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineCalDayPill: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineCalDayText: {
    fontSize: 12.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  quickTitleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  quickPresetPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  quickPresetText: {
    fontSize: 11,
    fontWeight: '600',
  },
  statusGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  statusOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: radii.pill,
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusOptionText: {
    fontSize: 12,
    fontWeight: '600',
  },
  dateGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  dateGridStacked: {
    flexDirection: 'column',
  },
  dateCol: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  rangePreviewPill: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    borderWidth: 1,
    borderRadius: radii.squircle,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginTop: 2,
  },
  rangePreview: {
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 1,
    minWidth: 0,
  },
  rangePreviewDays: {
    fontSize: 11.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  notifBox: {
    borderWidth: 1,
    borderRadius: radii.md,
    padding: 12,
    gap: 10,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  switchLabelWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flex: 1,
    minWidth: 0,
  },
  switchTexts: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  switchTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  switchSub: {
    fontSize: 11,
  },
  timeRow: {
    gap: 6,
  },
  timePresetsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  timeChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  timeChipText: {
    fontSize: 11.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  timeCustomInput: {
    minWidth: 0,
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    height: 30,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  eveningDivider: {
    borderTopWidth: 1,
    paddingTop: 10,
  },
  notifSummary: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  notesInput: {
    minWidth: 0,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    minHeight: 62,
    textAlignVertical: 'top',
  },
  errorBanner: {
    borderWidth: 1,
    borderRadius: radii.squircle,
    paddingHorizontal: 12,
    paddingVertical: 9,
    flexShrink: 0,
  },
  errorText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  footerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    flexShrink: 0,
  },
  footerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexShrink: 1,
    minWidth: 0,
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: 12,
    height: 38,
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  deleteBtnText: {
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 1,
    minWidth: 0,
  },
  cancelBtn: {
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: 15,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
    minWidth: 0,
  },
  saveBtn: {
    borderRadius: radii.pill,
    paddingHorizontal: 18,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  saveBtnText: {
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
    minWidth: 0,
  },
});

export default UniversityEvaluationModal;
