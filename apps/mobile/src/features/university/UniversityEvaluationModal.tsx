import React, { useEffect, useState } from 'react';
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type {
  UniversityCourseRecord,
  UniversityEvaluationRecord,
  UniversityEvaluationStatus,
} from '@organiza/shared/schema';
import {
  Bell,
  Calendar,
  Trash2,
  X,
} from '../../components/icons';
import { LiquidGlassCard } from '../../components/glass/LiquidGlassCard';
import { MacIconBadge } from '../../components/glass/MacIconBadge';
import { iconMetrics, radii, shadows, spacing, typography } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import { getTodayDateKey } from '../../db/client';
import {
  addDaysKey,
  formatEvaluationRangeNotion,
  formatShortDateEs,
  isValidDateKey,
  isValidTimeHHmm,
  resolveCoursePalette,
  resolveStatusVisuals,
  UNIVERSITY_STATUS_ORDER,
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
  const isNarrowScreen = windowWidth < 360;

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

  useEffect(() => {
    if (!visible) return;
    setErrorMsg(null);
    setConfirmDelete(false);

    if (evaluation) {
      setCourseId(evaluation.courseId);
      setTitle(evaluation.title);
      setStatus(evaluation.status);
      setStartDate(evaluation.startDate);
      setEndDate(evaluation.endDate);
      setReminderEnabled(Boolean(evaluation.reminderEnabled));
      setReminderTime(evaluation.reminderTime || '09:00');
      setNotifyLastDayEvening(Boolean(evaluation.notifyLastDayEvening));
      setNotes(evaluation.notes ?? '');
    } else {
      const baseDate = defaultDateKey || getTodayDateKey();
      setCourseId(defaultCourseId || courses[0]?.id || '');
      setTitle('');
      setStatus('pending');
      setStartDate(baseDate);
      setEndDate(addDaysKey(baseDate, 4));
      setReminderEnabled(true);
      setReminderTime('09:00');
      setNotifyLastDayEvening(true);
      setNotes('');
    }
  }, [visible, evaluation, defaultCourseId, defaultDateKey, courses]);

  const handleStartDateChange = (nextStart: string) => {
    setStartDate(nextStart);
    if (errorMsg) setErrorMsg(null);
    if (isValidDateKey(nextStart) && (!endDate || endDate < nextStart)) {
      setEndDate(nextStart);
    }
  };

  const handleApplyDuration = (deltaDays: number) => {
    const base = isValidDateKey(startDate) ? startDate : getTodayDateKey();
    setStartDate(base);
    setEndDate(addDaysKey(base, deltaDays));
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
      setErrorMsg('Fecha de inicio inválida. Usa formato AAAA-MM-DD.');
      return;
    }
    if (!isValidDateKey(endDate)) {
      setErrorMsg('Fecha de término inválida. Usa formato AAAA-MM-DD.');
      return;
    }
    if (endDate < startDate) {
      setErrorMsg('La fecha de término debe ser igual o posterior a la de inicio.');
      return;
    }
    if (reminderEnabled && !isValidTimeHHmm(reminderTime)) {
      setErrorMsg('Hora de aviso inválida. Usa formato HH:mm (ej. 09:00).');
      return;
    }

    onSave({
      courseId,
      title: cleanTitle,
      status,
      startDate: startDate.trim(),
      endDate: endDate.trim(),
      reminderEnabled,
      reminderTime: reminderTime.trim() || '09:00',
      notifyLastDayEvening,
      notes: notes.trim(),
    });
    onClose();
  };

  const renderDateField = (
    label: string,
    value: string,
    onChange: (next: string) => void
  ) => (
    <View style={styles.dateCol}>
      <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
        {label}
      </Text>
      {Platform.OS === 'web' ? (
        <View
          style={[
            styles.webInputWrap,
            {
              backgroundColor: theme.inputBg,
              borderColor: theme.glassBorder,
            },
          ]}
        >
          {React.createElement('input', {
            type: 'date',
            value,
            onChange: (event: { target: { value: string } }) =>
              onChange(event.target.value),
            style: {
              width: '100%',
              height: 40,
              border: 'none',
              backgroundColor: 'transparent',
              color: theme.textPrimary,
              fontSize: 13.5,
              fontFamily: 'inherit',
              colorScheme: isDark ? 'dark' : 'light',
              cursor: 'pointer',
            },
          })}
        </View>
      ) : (
        <TextInput
          value={value}
          onChangeText={onChange}
          placeholder="2026-12-03"
          placeholderTextColor={theme.textMuted}
          style={[
            styles.input,
            {
              backgroundColor: theme.inputBg,
              borderColor: theme.glassBorder,
              color: theme.textPrimary,
            },
          ]}
        />
      )}
    </View>
  );

  const validPreviewDates =
    isValidDateKey(startDate) &&
    isValidDateKey(endDate) &&
    endDate >= startDate;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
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
              style={[styles.closeButton, { backgroundColor: theme.pillBg }]}
              hitSlop={10}
            >
              <X
                size={18}
                color={theme.textSecondary}
                strokeWidth={iconMetrics.strokeWidth}
              />
            </Pressable>
          </View>

          <ScrollView
            style={[styles.formScrollView, { maxHeight: scrollMaxHeight }]}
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
              <TextInput
                value={title}
                onChangeText={(val) => {
                  setTitle(val);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="Ej. Cátedra 1, Ejercicio 2, Examen..."
                placeholderTextColor={theme.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.inputBg,
                    borderColor: theme.glassBorder,
                    color: theme.textPrimary,
                  },
                ]}
              />
              {!isEditing ? (
                <View style={styles.quickTitleRow}>
                  {TITLE_QUICK_CHIPS.map((preset) => (
                    <Pressable
                      key={preset}
                      onPress={() => setTitle(preset)}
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

            {/* Ventana de fechas inicio -> término */}
            <View style={styles.fieldGroup}>
              <View
                style={[
                  styles.dateGrid,
                  isNarrowScreen && styles.dateGridStacked,
                ]}
              >
                {renderDateField(
                  'Fecha inicio',
                  startDate,
                  handleStartDateChange
                )}
                {renderDateField('Fecha término', endDate, (val) => {
                  setEndDate(val);
                  if (errorMsg) setErrorMsg(null);
                })}
              </View>

              <View style={styles.quickTitleRow}>
                {DURATION_PRESETS.map((dur) => (
                  <Pressable
                    key={dur.label}
                    onPress={() => handleApplyDuration(dur.deltaDays)}
                    style={[
                      styles.quickPresetPill,
                      {
                        backgroundColor: theme.pillBg,
                        borderColor: theme.glassBorder,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.quickPresetText,
                        { color: theme.textSecondary },
                      ]}
                    >
                      {dur.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {validPreviewDates ? (
                <Text
                  style={[
                    styles.rangePreview,
                    { color: isDark ? '#60A5FA' : '#2563EB' },
                  ]}
                >
                  {formatEvaluationRangeNotion(startDate, endDate, false)}
                </Text>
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
                            onPress={() => setReminderTime(hhmm)}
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
                        onChangeText={setReminderTime}
                        placeholder="09:00"
                        placeholderTextColor={theme.textMuted}
                        maxLength={5}
                        style={[
                          styles.timeCustomInput,
                          {
                            backgroundColor: theme.card,
                            borderColor: theme.glassBorder,
                            color: theme.textPrimary,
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
                        : `Te avisaremos cada día a las ${reminderTime || '09:00'} desde el ${formatShortDateEs(startDate)} hasta el ${formatShortDateEs(endDate)}.`}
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
                  },
                ]}
              />
            </View>

            {errorMsg ? (
              <View
                style={[
                  styles.errorBanner,
                  { backgroundColor: theme.dangerSoft },
                ]}
              >
                <Text style={[styles.errorText, { color: theme.danger }]}>
                  {errorMsg}
                </Text>
              </View>
            ) : null}
          </ScrollView>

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
                  pressed && { opacity: 0.8 },
                ]}
              >
                <Trash2 size={14} color={theme.danger} strokeWidth={2} />
                <Text style={[styles.deleteBtnText, { color: theme.danger }]}>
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
                ]}
              >
                <Text
                  style={[styles.cancelBtnText, { color: theme.textSecondary }]}
                >
                  Cancelar
                </Text>
              </Pressable>
              <Pressable
                onPress={handleSubmit}
                style={({ pressed }) => [
                  styles.saveBtn,
                  { backgroundColor: theme.accentPrimary },
                  pressed && { opacity: 0.88 },
                ]}
              >
                <Text
                  style={[
                    styles.saveBtnText,
                    { color: theme.accentPrimaryText },
                  ]}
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
    maxWidth: 220,
  },
  courseChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  input: {
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    height: 42,
    fontSize: 14,
  },
  webInputWrap: {
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: 10,
    height: 42,
    justifyContent: 'center',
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
  rangePreview: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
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
  },
  switchTexts: {
    flex: 1,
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
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    height: 29,
    width: 68,
    fontSize: 12,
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
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    minHeight: 62,
    fontSize: 13,
    textAlignVertical: 'top',
  },
  errorBanner: {
    borderRadius: radii.squircle,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  errorText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  footerRow: {
    flexDirection: 'row',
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
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: 12,
    height: 38,
  },
  deleteBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  cancelBtn: {
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: 15,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  saveBtn: {
    borderRadius: radii.pill,
    paddingHorizontal: 18,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
});

export default UniversityEvaluationModal;
