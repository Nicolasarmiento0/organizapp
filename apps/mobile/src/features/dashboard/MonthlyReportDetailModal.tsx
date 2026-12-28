import React, { useState } from 'react';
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
  type MonthlyReportOvertimeEntryKind,
} from '@organiza/shared/monthlyReports';
import {
  formatClpAmount,
  formatExtraHoursDecimalEs,
  formatExtraMinutesLabel,
} from '@organiza/shared/shiftTime';
import {
  Bell,
  Briefcase,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Flag,
  Flame,
  GraduationCap,
  PieChart,
  Plus,
  Wallet,
  Wrench,
  X,
} from '../../components/icons';
import { copyTextToClipboard } from '../../utils/clipboard';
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
  isSelectedReportLive?: boolean;
  canGoPrev: boolean;
  canGoNext: boolean;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onSelectMonth: (monthKey: string) => void;
  onOpenPayrollSettings?: () => void;
  onOpenShiftAdjustment?: (dateKey: string) => void;
  onClose: () => void;
}

function getOvertimeKindLabel(kind: MonthlyReportOvertimeEntryKind): string {
  if (kind === 'extra_shift') return 'Turno extra';
  if (kind === 'double_shift') return 'Doble turno';
  return 'Extensión';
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
  isSelectedReportLive = false,
  canGoPrev,
  canGoNext,
  onPrevMonth,
  onNextMonth,
  onSelectMonth,
  onOpenPayrollSettings,
  onOpenShiftAdjustment,
  onClose,
}) => {
  const { theme, isDark } = useTheme();
  const { height: windowHeight } = useWindowDimensions();
  const [copiedSummary, setCopiedSummary] = useState(false);
  const sheetMaxHeight = Math.max(420, Math.round(windowHeight * 0.88));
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

  const overtimeAccent = isDark ? '#34D399' : '#059669';
  const overtimeBg = isDark
    ? 'rgba(16, 185, 129, 0.14)'
    : 'rgba(5, 150, 105, 0.09)';
  const overtimeBorder = isDark
    ? 'rgba(52, 211, 153, 0.34)'
    : 'rgba(5, 150, 105, 0.28)';

  const ot = selectedDetails.overtimeSummary;
  const periodStartKey =
    selectedDetails.payrollPeriod?.startDateKey ??
    selectedReport.periodStartDateKey;
  const periodEndKey =
    selectedDetails.payrollPeriod?.endDateKey ??
    selectedReport.periodEndDateKey ??
    selectedReport.cutoffDateKey;
  const periodLabel = periodStartKey
    ? `${formatShortDateKeyEs(periodStartKey)} – ${formatShortDateKeyEs(periodEndKey)}`
    : `Corte ${formatShortDateKeyEs(periodEndKey)}`;

  const handleCopyPayrollSummary = async () => {
    const lines: string[] = [
      `Reporte Horas Extras · ${formatMonthKeyLongEs(selectedReport.monthKey)}`,
      `Período laboral: ${periodLabel}`,
      `Tarifa ordinaria: ${formatClpAmount(ot.ordinaryHourlyRate)}/h | Hora extra (${ot.overtimeMultiplierPercent - 100}%): ${formatClpAmount(ot.overtimeHourlyRate)}/h`,
      `Total horas extras: ${formatExtraMinutesLabel(ot.totalExtraMinutes, false)} (${formatExtraHoursDecimalEs(ot.totalExtraMinutes)} h) en ${ot.extraDaysCount} ${ot.extraDaysCount === 1 ? 'día' : 'días'}`,
      `Monto estimado CLP: ${formatClpAmount(ot.estimatedExtraPayClp)}`,
    ];

    if (selectedDetails.overtimeEntries.length > 0) {
      lines.push('', 'Detalle por fecha:');
      for (const entry of selectedDetails.overtimeEntries) {
        const holTag = entry.isHoliday ? ` [Feriado: ${entry.holidayName ?? 'CL'}]` : '';
        const noteTag = entry.notes ? ` · ${entry.notes}` : '';
        lines.push(
          `- ${entry.dateKey} (${getOvertimeKindLabel(entry.kind)}): ${entry.title} ${entry.actualRange} -> ${formatExtraMinutesLabel(entry.extraMinutes)} (${formatClpAmount(entry.estimatedPayClp)})${holTag}${noteTag}`
        );
      }
    }

    if (selectedDetails.workedHolidays.length > 0) {
      lines.push('', `Feriados trabajados (${selectedDetails.workedHolidays.length}):`);
      for (const h of selectedDetails.workedHolidays) {
        lines.push(`- ${h.dateKey}: ${h.name} (${h.shiftTitle})`);
      }
    }

    const ok = await copyTextToClipboard(lines.join('\n'));
    if (ok) {
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2400);
    }
  };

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
                    {isSelectedReportLive ? 'En vivo · ' : ''}Período laboral{' '}
                    {periodLabel}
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

              {/* 0. Horas Extras y Estimación de Pago CLP */}
              <View style={styles.section}>
                <View style={styles.sectionHeaderBetween}>
                  <View style={styles.sectionHeader}>
                    <Wallet
                      size={15}
                      color={
                        ot.totalExtraMinutes > 0
                          ? overtimeAccent
                          : theme.textSecondary
                      }
                      strokeWidth={2.1}
                    />
                    <Text
                      style={[styles.sectionTitle, { color: theme.textPrimary }]}
                    >
                      Horas Extras y Pago Estimado
                    </Text>
                  </View>

                  <View style={styles.sectionActionsRow}>
                    {onOpenPayrollSettings ? (
                      <Pressable
                        onPress={onOpenPayrollSettings}
                        style={[
                          styles.inlineActionBtn,
                          {
                            backgroundColor: theme.pillBg,
                            borderColor: theme.glassBorder,
                          },
                          webPointer(),
                        ]}
                      >
                        <Wrench size={11} color={theme.textSecondary} />
                        <Text
                          style={[
                            styles.inlineActionText,
                            { color: theme.textSecondary },
                          ]}
                        >
                          Cierre / Tarifa
                        </Text>
                      </Pressable>
                    ) : null}

                    {onOpenShiftAdjustment ? (
                      <Pressable
                        onPress={() => {
                          onClose();
                          onOpenShiftAdjustment(periodEndKey);
                        }}
                        style={[
                          styles.inlineActionBtn,
                          {
                            backgroundColor: overtimeBg,
                            borderColor: overtimeBorder,
                          },
                          webPointer(),
                        ]}
                      >
                        <Plus size={11} color={overtimeAccent} strokeWidth={2.4} />
                        <Text
                          style={[
                            styles.inlineActionText,
                            { color: overtimeAccent },
                          ]}
                        >
                          Agregar
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>

                <View
                  style={[
                    styles.overtimeSummaryBox,
                    {
                      backgroundColor:
                        ot.totalExtraMinutes > 0
                          ? overtimeBg
                          : theme.cardElevated,
                      borderColor:
                        ot.totalExtraMinutes > 0
                          ? overtimeBorder
                          : theme.glassBorder,
                    },
                  ]}
                >
                  <View style={styles.overtimeMetricsRow}>
                    <View style={styles.overtimeMetricCol}>
                      <Text
                        style={[
                          styles.overtimeMetricLabel,
                          { color: theme.textSecondary },
                        ]}
                      >
                        Horas extras
                      </Text>
                      <Text
                        style={[
                          styles.overtimeMetricValue,
                          {
                            color:
                              ot.totalExtraMinutes > 0
                                ? overtimeAccent
                                : theme.textPrimary,
                          },
                        ]}
                      >
                        {formatExtraMinutesLabel(ot.totalExtraMinutes, false)}
                      </Text>
                      <Text
                        style={[
                          styles.overtimeMetricSub,
                          { color: theme.textSecondary },
                        ]}
                      >
                        {formatExtraHoursDecimalEs(ot.totalExtraMinutes)} h ·{' '}
                        {ot.extraDaysCount}{' '}
                        {ot.extraDaysCount === 1 ? 'día' : 'días'}
                      </Text>
                    </View>

                    <View style={styles.overtimeMetricCol}>
                      <Text
                        style={[
                          styles.overtimeMetricLabel,
                          { color: theme.textSecondary },
                        ]}
                      >
                        Pago estimado (CLP)
                      </Text>
                      <Text
                        style={[
                          styles.overtimeMetricValue,
                          {
                            color:
                              ot.estimatedExtraPayClp > 0
                                ? overtimeAccent
                                : theme.textPrimary,
                          },
                        ]}
                      >
                        {formatClpAmount(ot.estimatedExtraPayClp)}
                      </Text>
                      <Text
                        style={[
                          styles.overtimeMetricSub,
                          { color: theme.textSecondary },
                        ]}
                      >
                        {formatClpAmount(ot.overtimeHourlyRate)}/h (+
                        {ot.overtimeMultiplierPercent - 100}%)
                      </Text>
                    </View>
                  </View>

                  <View style={styles.inlineStatsRow}>
                    <View
                      style={[
                        styles.miniStatPill,
                        {
                          backgroundColor: theme.card,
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
                        Período: {periodLabel}
                      </Text>
                    </View>
                    {ot.extraShiftDaysCount > 0 ? (
                      <View
                        style={[
                          styles.miniStatPill,
                          {
                            backgroundColor: theme.card,
                            borderColor: theme.glassBorder,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.miniStatText,
                            { color: theme.textPrimary },
                          ]}
                        >
                          {ot.extraShiftDaysCount} turno
                          {ot.extraShiftDaysCount === 1 ? '' : 's'} extra
                        </Text>
                      </View>
                    ) : null}
                    {ot.extendedShiftDaysCount > 0 ? (
                      <View
                        style={[
                          styles.miniStatPill,
                          {
                            backgroundColor: theme.card,
                            borderColor: theme.glassBorder,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.miniStatText,
                            { color: theme.textPrimary },
                          ]}
                        >
                          {ot.extendedShiftDaysCount} extensión
                          {ot.extendedShiftDaysCount === 1 ? '' : 'es'}
                        </Text>
                      </View>
                    ) : null}
                    {ot.doubleShiftDaysCount > 0 ? (
                      <View
                        style={[
                          styles.miniStatPill,
                          {
                            backgroundColor: theme.card,
                            borderColor: theme.glassBorder,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.miniStatText,
                            { color: theme.textPrimary },
                          ]}
                        >
                          {ot.doubleShiftDaysCount} doble
                          {ot.doubleShiftDaysCount === 1 ? '' : 's'} turno
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  {selectedDetails.overtimeEntries.length > 0 ? (
                    <View style={styles.listStack}>
                      {selectedDetails.overtimeEntries.map((entry) => (
                        <Pressable
                          key={entry.blockId}
                          onPress={() => {
                            if (onOpenShiftAdjustment) {
                              onClose();
                              onOpenShiftAdjustment(entry.dateKey);
                            }
                          }}
                          style={[
                            styles.itemRow,
                            {
                              backgroundColor: theme.card,
                              borderColor: theme.glassBorder,
                            },
                            onOpenShiftAdjustment ? webPointer() : undefined,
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
                              {formatShortDateKeyEs(entry.dateKey)} ·{' '}
                              {entry.title}
                            </Text>
                            <Text
                              style={[
                                styles.itemSub,
                                { color: theme.textSecondary },
                              ]}
                              numberOfLines={2}
                            >
                              {getOvertimeKindLabel(entry.kind)} ·{' '}
                              {entry.plannedRange
                                ? `${entry.plannedRange} → ${entry.actualRange}`
                                : entry.actualRange}
                              {entry.isHoliday
                                ? ` · Feriado (${entry.holidayName ?? 'CL'})`
                                : ''}
                              {entry.notes ? ` · ${entry.notes}` : ''}
                            </Text>
                          </View>

                          <View style={styles.overtimeEntryRight}>
                            <Text
                              style={[
                                styles.overtimeEntryHours,
                                { color: overtimeAccent },
                              ]}
                            >
                              {formatExtraMinutesLabel(entry.extraMinutes)}
                            </Text>
                            <Text
                              style={[
                                styles.overtimeEntryPay,
                                { color: theme.textSecondary },
                              ]}
                            >
                              {formatClpAmount(entry.estimatedPayClp)}
                            </Text>
                          </View>
                        </Pressable>
                      ))}
                    </View>
                  ) : (
                    <Text
                      style={[styles.itemSub, { color: theme.textSecondary }]}
                    >
                      Aún no registraste turnos extras ni extensiones en este
                      período ({periodLabel}).
                    </Text>
                  )}

                  <Pressable
                    onPress={() => void handleCopyPayrollSummary()}
                    style={[
                      styles.copyPayrollBtn,
                      {
                        backgroundColor: theme.card,
                        borderColor: theme.glassBorder,
                      },
                      webPointer(),
                    ]}
                  >
                    {copiedSummary ? (
                      <Check size={13} color={overtimeAccent} strokeWidth={2.4} />
                    ) : (
                      <Copy size={13} color={theme.textPrimary} strokeWidth={2} />
                    )}
                    <Text
                      style={[
                        styles.copyPayrollBtnText,
                        {
                          color: copiedSummary
                            ? overtimeAccent
                            : theme.textPrimary,
                        },
                      ]}
                    >
                      {copiedSummary
                        ? 'Detalle copiado al portapapeles'
                        : 'Copiar detalle para liquidación'}
                    </Text>
                  </Pressable>
                </View>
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
                              {holiday.extraMinutes && holiday.extraMinutes > 0
                                ? ` · ${formatExtraMinutesLabel(holiday.extraMinutes)} extras`
                                : ''}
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
  sectionHeaderBetween: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  inlineActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  inlineActionText: {
    fontSize: 11,
    fontWeight: '700',
  },
  overtimeSummaryBox: {
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.sm,
  },
  overtimeMetricsRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  overtimeMetricCol: {
    flex: 1,
    gap: 2,
  },
  overtimeMetricLabel: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  overtimeMetricValue: {
    fontSize: 21,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  overtimeMetricSub: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  overtimeEntryRight: {
    alignItems: 'flex-end',
    gap: 2,
    flexShrink: 0,
  },
  overtimeEntryHours: {
    fontSize: 13,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  overtimeEntryPay: {
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  copyPayrollBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 36,
    borderRadius: radii.md,
    borderWidth: 1,
    marginTop: 2,
  },
  copyPayrollBtnText: {
    fontSize: 12,
    fontWeight: '700',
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
