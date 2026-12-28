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
import {
  addDaysToIsoDateKey,
  resolvePayrollPeriodForMonth,
  shiftMonthKey,
  type EffectivePayrollConfig,
  type PayrollCutoffOverride,
} from '@organiza/shared/payrollPeriod';
import {
  formatMonthKeyLongEs,
  formatShortDateKeyEs,
} from '@organiza/shared/monthlyReports';
import { formatClpAmount } from '@organiza/shared/shiftTime';
import { isIsoDateKey } from '@organiza/shared/shiftInitials';
import {
  CalendarMark,
  Check,
  RotateCcw,
  Wallet,
  X,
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
import type { SavePayrollSettingsInput } from './useMonthlyReports';

export interface PayrollSettingsModalProps {
  visible: boolean;
  config: EffectivePayrollConfig;
  selectedMonthKey: string | null;
  onSaveSettings: (patch: SavePayrollSettingsInput) => void;
  onUpdateMonthCutoff: (
    monthKey: string,
    override: PayrollCutoffOverride | null
  ) => void;
  onClose: () => void;
}

const CUTOFF_DAY_PRESETS = [20, 25, 28, 30, 31] as const;
const MULTIPLIER_PRESETS = [
  { label: '50% (1.5×)', percent: 150 },
  { label: '75% (1.75×)', percent: 175 },
  { label: '100% (2×)', percent: 200 },
] as const;

export const PayrollSettingsModal: React.FC<PayrollSettingsModalProps> = ({
  visible,
  config,
  selectedMonthKey,
  onSaveSettings,
  onUpdateMonthCutoff,
  onClose,
}) => {
  const { theme, isDark } = useTheme();
  const { height: windowHeight } = useWindowDimensions();
  const sheetMaxHeight = Math.max(420, Math.round(windowHeight * 0.88));
  const scrollMaxHeight = Math.max(200, sheetMaxHeight - 190);

  const [defaultCutoffDay, setDefaultCutoffDay] = useState(
    String(config.defaultCutoffDay)
  );
  const [weeklyHours, setWeeklyHours] = useState(
    String(config.weeklyHoursRegime)
  );
  const [ordinaryRate, setOrdinaryRate] = useState(
    String(config.ordinaryHourlyRate)
  );
  const [multiplierPercent, setMultiplierPercent] = useState(
    String(config.overtimeMultiplierPercent)
  );
  const [customOvertimeRate, setCustomOvertimeRate] = useState(
    config.customOvertimeHourlyRate ? String(config.customOvertimeHourlyRate) : ''
  );

  // Override del mes actualmente seleccionado
  const [monthStartInput, setMonthStartInput] = useState('');
  const [monthEndInput, setMonthEndInput] = useState('');

  useEffect(() => {
    if (!visible) return;
    setDefaultCutoffDay(String(config.defaultCutoffDay));
    setWeeklyHours(String(config.weeklyHoursRegime));
    setOrdinaryRate(String(config.ordinaryHourlyRate));
    setMultiplierPercent(String(config.overtimeMultiplierPercent));
    setCustomOvertimeRate(
      config.customOvertimeHourlyRate
        ? String(config.customOvertimeHourlyRate)
        : ''
    );
    if (selectedMonthKey) {
      const period = resolvePayrollPeriodForMonth(selectedMonthKey, config);
      setMonthStartInput(period.startDateKey);
      setMonthEndInput(period.endDateKey);
    } else {
      setMonthStartInput('');
      setMonthEndInput('');
    }
  }, [visible, config, selectedMonthKey]);

  const parsedCutoffDay = useMemo(() => {
    const n = Number(defaultCutoffDay.replace(/[^0-9]/g, ''));
    if (!Number.isFinite(n) || n < 1) return 28;
    return Math.min(31, Math.trunc(n));
  }, [defaultCutoffDay]);

  const parsedOrdinary = useMemo(() => {
    const n = Number(ordinaryRate.replace(/[^0-9]/g, ''));
    return Number.isFinite(n) && n >= 0 ? Math.round(n) : 3072;
  }, [ordinaryRate]);

  const parsedMultiplier = useMemo(() => {
    const n = Number(multiplierPercent.replace(/[^0-9]/g, ''));
    if (!Number.isFinite(n) || n < 100) return 150;
    return Math.min(400, Math.round(n));
  }, [multiplierPercent]);

  const parsedCustomOvertime = useMemo(() => {
    const clean = customOvertimeRate.replace(/[^0-9]/g, '').trim();
    if (!clean) return null;
    const n = Number(clean);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
  }, [customOvertimeRate]);

  const effectiveOvertimeRate = useMemo(() => {
    if (parsedCustomOvertime) return parsedCustomOvertime;
    return Math.round((parsedOrdinary * parsedMultiplier) / 100);
  }, [parsedOrdinary, parsedMultiplier, parsedCustomOvertime]);

  const monthOverridePreview = useMemo(() => {
    if (!selectedMonthKey) return null;
    const validEnd = isIsoDateKey(monthEndInput) ? monthEndInput.trim() : null;
    if (!validEnd) return null;
    const validStart =
      isIsoDateKey(monthStartInput) && monthStartInput.trim() <= validEnd
        ? monthStartInput.trim()
        : null;
    const nextMonthKey = shiftMonthKey(selectedMonthKey, 1);
    const nextMonthStart = addDaysToIsoDateKey(validEnd, 1);
    return {
      start: validStart,
      end: validEnd,
      nextMonthLabel: formatMonthKeyLongEs(nextMonthKey),
      nextMonthStart,
    };
  }, [selectedMonthKey, monthStartInput, monthEndInput]);

  const handleSave = () => {
    const parsedWeekly = Math.max(
      1,
      Math.min(60, Math.trunc(Number(weeklyHours.replace(/[^0-9]/g, '')) || 42))
    );

    const nextOverrides = { ...config.cutoffOverrides };
    if (selectedMonthKey && isIsoDateKey(monthEndInput)) {
      const basePeriod = resolvePayrollPeriodForMonth(selectedMonthKey, {
        ...config,
        defaultCutoffDay: parsedCutoffDay,
        cutoffOverrides: { ...config.cutoffOverrides, [selectedMonthKey]: undefined as unknown as PayrollCutoffOverride },
      });
      const cleanEnd = monthEndInput.trim();
      const cleanStart =
        isIsoDateKey(monthStartInput) && monthStartInput.trim() <= cleanEnd
          ? monthStartInput.trim()
          : undefined;
      const startDiffers = Boolean(
        cleanStart && cleanStart !== basePeriod.startDateKey
      );
      const endDiffers = cleanEnd !== basePeriod.endDateKey;

      if (startDiffers || endDiffers) {
        nextOverrides[selectedMonthKey] = {
          ...(startDiffers && cleanStart ? { startDateKey: cleanStart } : {}),
          endDateKey: cleanEnd,
        };
      } else {
        delete nextOverrides[selectedMonthKey];
      }
    }

    onSaveSettings({
      defaultCutoffDay: parsedCutoffDay,
      weeklyHoursRegime: parsedWeekly,
      ordinaryHourlyRate: parsedOrdinary,
      overtimeMultiplierPercent: parsedMultiplier,
      customOvertimeHourlyRate: parsedCustomOvertime,
      cutoffOverrides: nextOverrides,
    });
    onClose();
  };

  const hasSelectedMonthOverride = Boolean(
    selectedMonthKey && config.cutoffOverrides[selectedMonthKey]
  );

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
              ? 'rgba(5, 7, 10, 0.78)'
              : 'rgba(15, 17, 21, 0.36)',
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
          {/* Header */}
          <View style={styles.headerRow}>
            <View style={styles.headerLeft}>
              <View
                style={[
                  styles.headerBadge,
                  {
                    backgroundColor: theme.accentPrimarySoft,
                    borderColor: theme.accentPrimaryBorder,
                  },
                ]}
              >
                <Wallet
                  size={17}
                  color={theme.accentPrimaryLink}
                  strokeWidth={2}
                />
              </View>
              <View style={styles.headerCol}>
                <Text style={[styles.title, { color: theme.textPrimary }]}>
                  Cierre de Mes y Tarifas CLP
                </Text>
                <Text
                  style={[styles.subtitle, { color: theme.textSecondary }]}
                  numberOfLines={1}
                >
                  Configura tu corte laboral y valor hora extra
                </Text>
              </View>
            </View>

            <Pressable
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: theme.pillBg }]}
              accessibilityLabel="Cerrar configuración de nómina"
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
            {/* 1. Día de cierre general */}
            <View
              style={[
                styles.sectionCard,
                {
                  backgroundColor: theme.cardElevated,
                  borderColor: theme.glassBorder,
                },
              ]}
            >
              <View style={styles.sectionTitleRow}>
                <CalendarMark
                  size={15}
                  color={theme.accentPrimaryLink}
                  strokeWidth={2}
                />
                <Text
                  style={[styles.sectionTitle, { color: theme.textPrimary }]}
                >
                  Día de cierre general (por defecto)
                </Text>
              </View>
              <Text style={[styles.helperText, { color: theme.textSecondary }]}>
                Si cierras el día {parsedCutoffDay}, cualquier hora extra
                trabajada después del {parsedCutoffDay} pasa automáticamente al
                pago del mes siguiente.
              </Text>

              <View style={styles.presetsRow}>
                {CUTOFF_DAY_PRESETS.map((day) => {
                  const active = parsedCutoffDay === day;
                  return (
                    <Pressable
                      key={day}
                      onPress={() => setDefaultCutoffDay(String(day))}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active
                            ? theme.accentPrimary
                            : theme.inputBg,
                          borderColor: active
                            ? theme.accentPrimary
                            : theme.glassBorder,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          {
                            color: active
                              ? theme.accentPrimaryText
                              : theme.textPrimary,
                          },
                        ]}
                      >
                        Día {day}
                      </Text>
                    </Pressable>
                  );
                })}
                <TextInput
                  value={defaultCutoffDay}
                  onChangeText={setDefaultCutoffDay}
                  keyboardType="number-pad"
                  maxLength={2}
                  placeholder="28"
                  placeholderTextColor={theme.textMuted}
                  style={[
                    styles.miniNumInput,
                    {
                      backgroundColor: theme.inputBg,
                      borderColor: theme.glassBorder,
                      color: theme.textPrimary,
                    },
                  ]}
                />
              </View>
            </View>

            {/* 2. Ajuste puntual para el mes seleccionado */}
            {selectedMonthKey ? (
              <View
                style={[
                  styles.sectionCard,
                  {
                    backgroundColor: theme.cardElevated,
                    borderColor: theme.glassBorder,
                  },
                ]}
              >
                <View style={styles.sectionHeaderBetween}>
                  <Text
                    style={[styles.sectionTitle, { color: theme.textPrimary }]}
                  >
                    Período de {formatMonthKeyLongEs(selectedMonthKey)}
                  </Text>
                  {hasSelectedMonthOverride ? (
                    <Pressable
                      onPress={() => {
                        onUpdateMonthCutoff(selectedMonthKey, null);
                      }}
                      style={[
                        styles.resetPill,
                        {
                          backgroundColor: theme.pillBg,
                          borderColor: theme.glassBorder,
                        },
                      ]}
                    >
                      <RotateCcw size={11} color={theme.textSecondary} />
                      <Text
                        style={[
                          styles.resetPillText,
                          { color: theme.textSecondary },
                        ]}
                      >
                        Restaurar
                      </Text>
                    </Pressable>
                  ) : null}
                </View>

                <View style={styles.dualInputsRow}>
                  <View style={styles.fieldCol}>
                    <Text
                      style={[styles.fieldLabel, { color: theme.textSecondary }]}
                    >
                      Desde (AAAA-MM-DD)
                    </Text>
                    <TextInput
                      value={monthStartInput}
                      onChangeText={setMonthStartInput}
                      placeholder="2026-04-01"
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
                  </View>

                  <View style={styles.fieldCol}>
                    <Text
                      style={[styles.fieldLabel, { color: theme.textSecondary }]}
                    >
                      Cierre (AAAA-MM-DD)
                    </Text>
                    <TextInput
                      value={monthEndInput}
                      onChangeText={setMonthEndInput}
                      placeholder="2026-04-28"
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
                  </View>
                </View>

                <View style={styles.quickStartRow}>
                  <Pressable
                    onPress={() => setMonthStartInput(`${selectedMonthKey}-01`)}
                    style={[
                      styles.smallActionChip,
                      {
                        backgroundColor: theme.pillBg,
                        borderColor: theme.glassBorder,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.smallActionText,
                        { color: theme.textSecondary },
                      ]}
                    >
                      Partir el día 1 ({formatShortDateKeyEs(`${selectedMonthKey}-01`)})
                    </Text>
                  </Pressable>
                </View>

                {monthOverridePreview ? (
                  <Text
                    style={[styles.helperText, { color: theme.textSecondary }]}
                  >
                    Las horas extras desde el{' '}
                    <Text style={{ color: theme.textPrimary, fontWeight: '700' }}>
                      {formatShortDateKeyEs(monthOverridePreview.nextMonthStart)}
                    </Text>{' '}
                    entrarán automáticamente en{' '}
                    <Text style={{ color: theme.textPrimary, fontWeight: '700' }}>
                      {monthOverridePreview.nextMonthLabel}
                    </Text>
                    .
                  </Text>
                ) : null}
              </View>
            ) : null}

            {/* 3. Tarifas CLP */}
            <View
              style={[
                styles.sectionCard,
                {
                  backgroundColor: theme.cardElevated,
                  borderColor: theme.glassBorder,
                },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                Valores de Hora (CLP)
              </Text>

              <View style={styles.dualInputsRow}>
                <View style={styles.fieldCol}>
                  <Text
                    style={[styles.fieldLabel, { color: theme.textSecondary }]}
                  >
                    Hora ordinaria (CLP)
                  </Text>
                  <TextInput
                    value={ordinaryRate}
                    onChangeText={setOrdinaryRate}
                    keyboardType="number-pad"
                    placeholder="3072"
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
                </View>

                <View style={styles.fieldCol}>
                  <Text
                    style={[styles.fieldLabel, { color: theme.textSecondary }]}
                  >
                    Jornada semanal (hrs)
                  </Text>
                  <TextInput
                    value={weeklyHours}
                    onChangeText={setWeeklyHours}
                    keyboardType="number-pad"
                    placeholder="42"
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
                </View>
              </View>

              <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
                Recargo hora extra
              </Text>
              <View style={styles.presetsRow}>
                {MULTIPLIER_PRESETS.map((opt) => {
                  const active =
                    !parsedCustomOvertime && parsedMultiplier === opt.percent;
                  return (
                    <Pressable
                      key={opt.percent}
                      onPress={() => {
                        setCustomOvertimeRate('');
                        setMultiplierPercent(String(opt.percent));
                      }}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active
                            ? theme.accentPrimary
                            : theme.inputBg,
                          borderColor: active
                            ? theme.accentPrimary
                            : theme.glassBorder,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          {
                            color: active
                              ? theme.accentPrimaryText
                              : theme.textPrimary,
                          },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.fieldCol}>
                <Text
                  style={[styles.fieldLabel, { color: theme.textSecondary }]}
                >
                  Valor hora extra manual (opcional — vacío usa cálculo automático)
                </Text>
                <TextInput
                  value={customOvertimeRate}
                  onChangeText={setCustomOvertimeRate}
                  keyboardType="number-pad"
                  placeholder={`Automático: ${Math.round((parsedOrdinary * parsedMultiplier) / 100)}`}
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
              </View>

              <View
                style={[
                  styles.rateSummaryBanner,
                  {
                    backgroundColor: theme.accentPrimarySoft,
                    borderColor: theme.accentPrimaryBorder,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.rateSummaryLabel,
                    { color: theme.textSecondary },
                  ]}
                >
                  Valor aplicado por hora extra (día, noche, fin de semana o feriado fuera de turno)
                </Text>
                <Text
                  style={[
                    styles.rateSummaryValue,
                    { color: theme.accentPrimaryLink },
                  ]}
                >
                  {formatClpAmount(effectiveOvertimeRate)} / hr
                </Text>
              </View>
            </View>
          </ScrollView>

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
              style={[
                styles.saveBtn,
                { backgroundColor: theme.accentPrimary },
              ]}
            >
              <Check
                size={15}
                color={theme.accentPrimaryText}
                strokeWidth={2.5}
              />
              <Text
                style={[
                  styles.saveBtnText,
                  { color: theme.accentPrimaryText },
                ]}
              >
                Guardar y recalcular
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
    maxWidth: 540,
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
  headerCol: {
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
  sectionCard: {
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    gap: 10,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionHeaderBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  helperText: {
    fontSize: 12,
    lineHeight: 17,
  },
  presetsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  miniNumInput: {
    width: 56,
    height: 32,
    borderRadius: radii.pill,
    borderWidth: 1,
    textAlign: 'center',
    fontSize: 12.5,
    fontWeight: '700',
  },
  dualInputsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  fieldCol: {
    flex: 1,
    gap: 4,
  },
  fieldLabel: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  input: {
    height: 38,
    borderRadius: radii.squircle,
    borderWidth: 1,
    paddingHorizontal: 10,
    fontSize: 13,
    fontWeight: '600',
  },
  quickStartRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  smallActionChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  smallActionText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  resetPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  resetPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  rateSummaryBanner: {
    padding: 12,
    borderRadius: radii.md,
    borderWidth: 1,
    gap: 4,
  },
  rateSummaryLabel: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  rateSummaryValue: {
    fontSize: 20,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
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
  },
  saveBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
});
