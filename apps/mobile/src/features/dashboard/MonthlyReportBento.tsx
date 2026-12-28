import React from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import type { MonthlyReportRecord } from '@organiza/shared/schema';
import {
  formatMonthKeyLongEs,
  formatMonthKeyShortEs,
  formatShortDateKeyEs,
  type MonthlyReportDetails,
  type NextMonthlyReportInfo,
} from '@organiza/shared/monthlyReports';
import {
  formatClpAmount,
  formatExtraMinutesLabel,
} from '@organiza/shared/shiftTime';
import {
  ArrowUpRight,
  Bell,
  Calendar,
  CalendarMark,
  ChevronLeft,
  ChevronRight,
  Flag,
  Flame,
  GraduationCap,
  PieChart,
  Plus,
  Wallet,
  Wrench,
  Zap,
} from '../../components/icons';
import { LiquidGlassCard } from '../../components/glass/LiquidGlassCard';
import { MacIconBadge } from '../../components/glass/MacIconBadge';
import { radii, spacing, typography } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';

export interface MonthlyReportBentoProps {
  reports: MonthlyReportRecord[];
  selectedReport: MonthlyReportRecord | null;
  selectedDetails: MonthlyReportDetails;
  isSelectedReportLive?: boolean;
  canGoPrev: boolean;
  canGoNext: boolean;
  nextReportInfo: NextMonthlyReportInfo;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onSelectMonth: (monthKey: string) => void;
  onOpenDetail: () => void;
  onOpenPayrollSettings?: () => void;
  onOpenQuickExtra?: () => void;
}

function webPointer(): ViewStyle | undefined {
  return Platform.OS === 'web'
    ? ({ cursor: 'pointer', userSelect: 'none' } as unknown as ViewStyle)
    : undefined;
}

export const MonthlyReportBento: React.FC<MonthlyReportBentoProps> = ({
  reports,
  selectedReport,
  selectedDetails,
  isSelectedReportLive = false,
  canGoPrev,
  canGoNext,
  nextReportInfo,
  onPrevMonth,
  onNextMonth,
  onSelectMonth,
  onOpenDetail,
  onOpenPayrollSettings,
  onOpenQuickExtra,
}) => {
  const { theme, isDark } = useTheme();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 960;
  const isTabletOrWide = width >= 640;

  // Estado vacío limpio mientras no se haya generado ningún reporte mensual
  if (reports.length === 0 || !selectedReport) {
    return (
      <LiquidGlassCard
        style={styles.card}
        contentStyle={styles.emptyCardContent}
      >
        <View style={styles.emptyHeaderRow}>
          <View style={styles.titleWithBadge}>
            <MacIconBadge
              icon={PieChart}
              module="dashboard"
              containerSize={36}
              size={18}
            />
            <View style={styles.titleCol}>
              <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                Reporte Mensual
              </Text>
              <Text style={[styles.emptyMessage, { color: theme.textSecondary }]}>
                Aquí estarán tus reportes mensuales con horas extras, feriados trabajados y cálculo estimado en CLP. Cierre por defecto el día 28 (modificable).
              </Text>
            </View>
          </View>

          <View
            style={[
              styles.nextCutoffPill,
              {
                backgroundColor: theme.pillBg,
                borderColor: theme.glassBorder,
              },
            ]}
          >
            <CalendarMark size={13} color={theme.textSecondary} strokeWidth={2} />
            <Text style={[styles.nextCutoffText, { color: theme.textSecondary }]}>
              Próximo · {nextReportInfo.shortDateLabel}
            </Text>
          </View>
        </View>
      </LiquidGlassCard>
    );
  }

  const hasWorkedHolidays = selectedReport.workedHolidaysCount > 0;
  const otSummary = selectedDetails.overtimeSummary;
  const extraMinutesTotal =
    otSummary.totalExtraMinutes || selectedReport.extraMinutesTotal || 0;
  const extraDaysCount =
    otSummary.extraDaysCount || selectedReport.extraShiftsDaysCount || 0;
  const estimatedPayClp =
    otSummary.estimatedExtraPayClp || selectedReport.estimatedOvertimePayClp || 0;
  const hasOvertime = extraMinutesTotal > 0;

  const periodStartKey =
    selectedDetails.payrollPeriod?.startDateKey ??
    selectedReport.periodStartDateKey;
  const periodEndKey =
    selectedDetails.payrollPeriod?.endDateKey ??
    selectedReport.periodEndDateKey ??
    selectedReport.cutoffDateKey;
  const periodRangeLabel = periodStartKey
    ? `${formatShortDateKeyEs(periodStartKey)} – ${formatShortDateKeyEs(periodEndKey)}`
    : `Corte ${formatShortDateKeyEs(periodEndKey)}`;

  const evalsAllDone =
    selectedReport.evaluationsTotal > 0 &&
    selectedReport.evaluationsCompleted >= selectedReport.evaluationsTotal;
  const remindersAllDone =
    selectedReport.remindersTotal > 0 &&
    selectedReport.remindersCompleted >= selectedReport.remindersTotal;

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

  const kpiTileWidth = isDesktop
    ? ('15.6%' as const)
    : isTabletOrWide
      ? ('31.8%' as const)
      : ('48.2%' as const);

  return (
    <LiquidGlassCard style={styles.card} contentStyle={styles.cardContent}>
      {/* Cabecera: Título + Navegación mes a mes + Botón Ver desglose */}
      <View style={styles.headerRow}>
        <View style={styles.titleWithBadge}>
          <MacIconBadge
            icon={PieChart}
            module="dashboard"
            containerSize={36}
            size={18}
          />
          <View style={styles.titleCol}>
            <View style={styles.titleLineRow}>
              <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                Reporte Mensual
              </Text>
              <View
                style={[
                  styles.monthTagPill,
                  {
                    backgroundColor: theme.accentPrimarySoft,
                    borderColor: theme.accentPrimaryBorder,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.monthTagText,
                    { color: theme.accentPrimaryLink },
                  ]}
                >
                  {formatMonthKeyLongEs(selectedReport.monthKey)}
                </Text>
              </View>
              {isSelectedReportLive ? (
                <View
                  style={[
                    styles.livePill,
                    {
                      backgroundColor: overtimeBg,
                      borderColor: overtimeBorder,
                    },
                  ]}
                >
                  <Text style={[styles.livePillText, { color: overtimeAccent }]}>
                    En vivo
                  </Text>
                </View>
              ) : null}
            </View>
            <Text style={[styles.cardSubtitle, { color: theme.textSecondary }]}>
              Período laboral: {periodRangeLabel} · Tarifa extra{' '}
              {formatClpAmount(otSummary.overtimeHourlyRate)}/h
            </Text>
          </View>
        </View>

        <View style={styles.controlsRow}>
          {onOpenQuickExtra ? (
            <Pressable
              onPress={onOpenQuickExtra}
              style={({ pressed }) => [
                styles.quickActionBtn,
                {
                  backgroundColor: overtimeBg,
                  borderColor: overtimeBorder,
                },
                pressed && { opacity: 0.82 },
                webPointer(),
              ]}
              accessibilityLabel="Registrar turno extra o extensión"
            >
              <Plus size={13} color={overtimeAccent} strokeWidth={2.4} />
              <Text
                style={[styles.quickActionBtnText, { color: overtimeAccent }]}
                numberOfLines={1}
              >
                Extra
              </Text>
            </Pressable>
          ) : null}

          {onOpenPayrollSettings ? (
            <Pressable
              onPress={onOpenPayrollSettings}
              style={({ pressed }) => [
                styles.iconActionBtn,
                {
                  backgroundColor: theme.card,
                  borderColor: theme.glassBorder,
                },
                pressed && { opacity: 0.82 },
                webPointer(),
              ]}
              accessibilityLabel="Configurar cierre de mes y tarifa CLP"
            >
              <Wrench size={13} color={theme.textSecondary} strokeWidth={2} />
            </Pressable>
          ) : null}
          {/* Selector mes a mes */}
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
              disabled={!canGoPrev}
              style={[styles.segArrowBtn, webPointer(), !canGoPrev && styles.disabledBtn]}
              accessibilityLabel="Reporte del mes anterior"
            >
              <ChevronLeft
                size={14}
                color={canGoPrev ? theme.textPrimary : theme.textMuted}
                strokeWidth={2.2}
              />
            </Pressable>
            <View style={styles.segMonthCenter}>
              <Text
                style={[styles.segMonthText, { color: theme.textPrimary }]}
                numberOfLines={1}
              >
                {formatMonthKeyShortEs(selectedReport.monthKey)}
              </Text>
            </View>
            <Pressable
              onPress={onNextMonth}
              disabled={!canGoNext}
              style={[styles.segArrowBtn, webPointer(), !canGoNext && styles.disabledBtn]}
              accessibilityLabel="Reporte del mes siguiente"
            >
              <ChevronRight
                size={14}
                color={canGoNext ? theme.textPrimary : theme.textMuted}
                strokeWidth={2.2}
              />
            </Pressable>
          </View>

          <Pressable
            onPress={onOpenDetail}
            style={({ pressed }) => [
              styles.detailBtn,
              {
                backgroundColor: theme.accentPrimarySoft,
                borderColor: theme.accentPrimaryBorder,
              },
              pressed && { opacity: 0.82 },
              webPointer(),
            ]}
            accessibilityLabel="Ver desglose del reporte mensual"
          >
            <Text
              style={[styles.detailBtnText, { color: theme.accentPrimaryLink }]}
              numberOfLines={1}
            >
              Desglose
            </Text>
            <ArrowUpRight
              size={13}
              color={theme.accentPrimaryLink}
              strokeWidth={2.2}
            />
          </Pressable>
        </View>
      </View>

      {/* Chips rápidos mes a mes cuando existen 2 o más reportes */}
      {reports.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.monthChipsRow}
        >
          {reports.map((rep) => {
            const active = rep.monthKey === selectedReport.monthKey;
            return (
              <Pressable
                key={rep.id}
                onPress={() => onSelectMonth(rep.monthKey)}
                style={[
                  styles.monthChip,
                  {
                    backgroundColor: active ? theme.accentPrimary : theme.pillBg,
                    borderColor: active ? theme.accentPrimary : theme.glassBorder,
                  },
                  webPointer(),
                ]}
              >
                <Text
                  style={[
                    styles.monthChipText,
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
      ) : null}

      {/* Bloque narrativo destacado (resumen natural + aviso de feriados trabajados) */}
      <Pressable
        onPress={onOpenDetail}
        style={({ pressed }) => [
          styles.summaryBox,
          {
            backgroundColor: theme.cardElevated,
            borderColor: hasWorkedHolidays ? holidayBorder : theme.glassBorder,
          },
          pressed && { opacity: 0.9 },
          webPointer(),
        ]}
      >
        <View
          style={[
            styles.summaryAccentBar,
            {
              backgroundColor: hasWorkedHolidays
                ? holidayAccent
                : theme.accentPrimary,
            },
          ]}
        />
        <View style={styles.summaryBodyCol}>
          <Text style={[styles.summaryText, { color: theme.textPrimary }]}>
            {selectedReport.summaryText}
          </Text>

          {hasWorkedHolidays && selectedDetails.workedHolidays.length > 0 ? (
            <View style={styles.holidayChipsWrap}>
              <View
                style={[
                  styles.holidayReminderBadge,
                  {
                    backgroundColor: holidayBg,
                    borderColor: holidayBorder,
                  },
                ]}
              >
                <Flag size={11} color={holidayAccent} strokeWidth={2.2} />
                <Text
                  style={[
                    styles.holidayReminderLabel,
                    { color: holidayAccent },
                  ]}
                >
                  Recuérdalo:
                </Text>
              </View>
              {selectedDetails.workedHolidays.map((h) => (
                <View
                  key={h.dateKey}
                  style={[
                    styles.holidayChip,
                    {
                      backgroundColor: holidayBg,
                      borderColor: holidayBorder,
                    },
                  ]}
                >
                  <Text
                    style={[styles.holidayChipText, { color: theme.textPrimary }]}
                    numberOfLines={1}
                  >
                    {formatShortDateKeyEs(h.dateKey)} · {h.shortName}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      </Pressable>

      {/* Grilla de 6 métricas clave del mes (Horas Extras & CLP + Feriados + Eventos + Hábitos + Eval + Rec) */}
      <View style={styles.kpiGrid}>
        {/* 0. Horas Extras y Pago Estimado CLP */}
        <Pressable
          onPress={onOpenDetail}
          style={[
            styles.kpiTile,
            {
              width: isDesktop
                ? '22%'
                : isTabletOrWide
                  ? '31.8%'
                  : '100%',
              backgroundColor: hasOvertime ? overtimeBg : theme.cardElevated,
              borderColor: hasOvertime ? overtimeBorder : theme.glassBorder,
            },
            webPointer(),
          ]}
        >
          <View style={styles.kpiTopRow}>
            <Text style={[styles.kpiLabel, { color: theme.textSecondary }]}>
              Horas Extras
            </Text>
            {hasOvertime ? (
              <Wallet size={14} color={overtimeAccent} strokeWidth={2} />
            ) : (
              <Zap size={14} color={theme.textMuted} strokeWidth={2} />
            )}
          </View>
          <Text
            style={[
              styles.kpiValue,
              { color: hasOvertime ? overtimeAccent : theme.textPrimary },
            ]}
            numberOfLines={1}
          >
            {hasOvertime
              ? `${formatExtraMinutesLabel(extraMinutesTotal, false)} · ${formatClpAmount(estimatedPayClp)}`
              : '0h'}
          </Text>
          <Text
            style={[styles.kpiMeta, { color: theme.textSecondary }]}
            numberOfLines={1}
          >
            {hasOvertime
              ? `${extraDaysCount} ${extraDaysCount === 1 ? 'día' : 'días'} · ${formatClpAmount(otSummary.overtimeHourlyRate)}/h`
              : 'Sin extras en el período'}
          </Text>
        </Pressable>

        {/* 1. Feriados trabajados */}
        <Pressable
          onPress={onOpenDetail}
          style={[
            styles.kpiTile,
            {
              width: kpiTileWidth,
              backgroundColor: hasWorkedHolidays ? holidayBg : theme.cardElevated,
              borderColor: hasWorkedHolidays ? holidayBorder : theme.glassBorder,
            },
            webPointer(),
          ]}
        >
          <View style={styles.kpiTopRow}>
            <Text style={[styles.kpiLabel, { color: theme.textSecondary }]}>
              Feriados
            </Text>
            <Flag
              size={14}
              color={hasWorkedHolidays ? holidayAccent : theme.textMuted}
              strokeWidth={2}
            />
          </View>
          <Text
            style={[
              styles.kpiValue,
              { color: hasWorkedHolidays ? holidayAccent : theme.textPrimary },
            ]}
          >
            {selectedReport.workedHolidaysCount}
          </Text>
          <Text
            style={[styles.kpiMeta, { color: theme.textSecondary }]}
            numberOfLines={1}
          >
            {selectedReport.workedHolidaysCount === 0
              ? 'Ninguno trabajado'
              : selectedReport.workedHolidaysCount === 1
                ? '1 trabajado · recuérdalo'
                : `${selectedReport.workedHolidaysCount} trabajados`}
          </Text>
        </Pressable>

        {/* 2. Eventos */}
        <Pressable
          onPress={onOpenDetail}
          style={[
            styles.kpiTile,
            {
              width: kpiTileWidth,
              backgroundColor: theme.cardElevated,
              borderColor: theme.glassBorder,
            },
            webPointer(),
          ]}
        >
          <View style={styles.kpiTopRow}>
            <Text style={[styles.kpiLabel, { color: theme.textSecondary }]}>
              Eventos
            </Text>
            <Calendar size={14} color={theme.accentPrimaryLink} strokeWidth={2} />
          </View>
          <Text style={[styles.kpiValue, { color: theme.textPrimary }]}>
            {selectedReport.eventsCount}
          </Text>
          <Text
            style={[styles.kpiMeta, { color: theme.textSecondary }]}
            numberOfLines={1}
          >
            {selectedDetails.workShiftsCount > 0
              ? `${selectedDetails.workShiftsCount} turnos en el mes`
              : selectedReport.eventsCount === 1
                ? '1 evento en agenda'
                : `${selectedReport.eventsCount} en calendario`}
          </Text>
        </Pressable>

        {/* 3. Hábitos */}
        <Pressable
          onPress={onOpenDetail}
          style={[
            styles.kpiTile,
            {
              width: kpiTileWidth,
              backgroundColor: theme.cardElevated,
              borderColor: theme.glassBorder,
            },
            webPointer(),
          ]}
        >
          <View style={styles.kpiTopRow}>
            <Text style={[styles.kpiLabel, { color: theme.textSecondary }]}>
              Hábitos
            </Text>
            <Flame size={14} color={theme.accentPrimaryLink} strokeWidth={2} />
          </View>
          <Text style={[styles.kpiValue, { color: theme.textPrimary }]}>
            {selectedReport.habitsScheduledCount > 0
              ? `${selectedReport.habitsCompletionPercent}%`
              : '—'}
          </Text>
          {selectedReport.habitsScheduledCount > 0 ? (
            <View style={[styles.miniBarTrack, { backgroundColor: theme.pillBg }]}>
              <View
                style={[
                  styles.miniBarFill,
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
          ) : (
            <Text
              style={[styles.kpiMeta, { color: theme.textMuted }]}
              numberOfLines={1}
            >
              Sin hábitos activos
            </Text>
          )}
        </Pressable>

        {/* 4. Evaluaciones */}
        <Pressable
          onPress={onOpenDetail}
          style={[
            styles.kpiTile,
            {
              width: kpiTileWidth,
              backgroundColor: theme.cardElevated,
              borderColor: theme.glassBorder,
            },
            webPointer(),
          ]}
        >
          <View style={styles.kpiTopRow}>
            <Text style={[styles.kpiLabel, { color: theme.textSecondary }]}>
              Evaluaciones
            </Text>
            <GraduationCap
              size={14}
              color={evalsAllDone ? theme.success : theme.textSecondary}
              strokeWidth={2}
            />
          </View>
          <Text style={[styles.kpiValue, { color: theme.textPrimary }]}>
            {selectedReport.evaluationsTotal > 0
              ? `${selectedReport.evaluationsCompleted}/${selectedReport.evaluationsTotal}`
              : '—'}
          </Text>
          <Text
            style={[
              styles.kpiMeta,
              {
                color: evalsAllDone
                  ? theme.success
                  : selectedReport.evaluationsTotal > 0
                    ? theme.textSecondary
                    : theme.textMuted,
              },
            ]}
            numberOfLines={1}
          >
            {selectedReport.evaluationsTotal === 0
              ? 'Sin evaluaciones'
              : evalsAllDone
                ? 'Cumplidas'
                : `${selectedReport.evaluationsTotal - selectedReport.evaluationsCompleted} pend.`}
          </Text>
        </Pressable>

        {/* 5. Recordatorios */}
        <Pressable
          onPress={onOpenDetail}
          style={[
            styles.kpiTile,
            {
              width: kpiTileWidth,
              backgroundColor: theme.cardElevated,
              borderColor: theme.glassBorder,
            },
            webPointer(),
          ]}
        >
          <View style={styles.kpiTopRow}>
            <Text style={[styles.kpiLabel, { color: theme.textSecondary }]}>
              Recordatorios
            </Text>
            <Bell
              size={14}
              color={remindersAllDone ? theme.success : theme.textSecondary}
              strokeWidth={2}
            />
          </View>
          <Text style={[styles.kpiValue, { color: theme.textPrimary }]}>
            {selectedReport.remindersTotal > 0
              ? `${selectedReport.remindersCompleted}/${selectedReport.remindersTotal}`
              : '—'}
          </Text>
          <Text
            style={[
              styles.kpiMeta,
              {
                color: remindersAllDone
                  ? theme.success
                  : selectedReport.remindersTotal > 0
                    ? theme.textSecondary
                    : theme.textMuted,
              },
            ]}
            numberOfLines={1}
          >
            {selectedReport.remindersTotal === 0
              ? 'Sin recordatorios'
              : remindersAllDone
                ? 'Cumplidos'
                : `${selectedReport.remindersTotal - selectedReport.remindersCompleted} pend.`}
          </Text>
        </Pressable>
      </View>
    </LiquidGlassCard>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 24,
  },
  emptyCardContent: {
    paddingVertical: spacing.md,
  },
  emptyHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  emptyMessage: {
    fontSize: 12.5,
    lineHeight: 18,
    marginTop: 2,
    ...typography.body,
  },
  nextCutoffPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
    flexShrink: 0,
  },
  nextCutoffText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  cardContent: {
    gap: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  titleWithBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
    minWidth: 220,
  },
  titleCol: {
    flex: 1,
    minWidth: 0,
  },
  titleLineRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  cardTitle: {
    fontSize: 17,
    ...typography.cardTitle,
  },
  cardSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  monthTagPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  monthTagText: {
    fontSize: 11,
    fontWeight: '700',
  },
  livePill: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  livePillText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  controlsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  quickActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    height: 32,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  quickActionBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  iconActionBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentedNav: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.pill,
    borderWidth: 1,
    height: 32,
    overflow: 'hidden',
  },
  segArrowBtn: {
    width: 30,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledBtn: {
    opacity: 0.4,
  },
  segMonthCenter: {
    paddingHorizontal: 8,
    minWidth: 68,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segMonthText: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  detailBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    height: 32,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  detailBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  monthChipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 1,
  },
  monthChip: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  monthChipText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  summaryBox: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderRadius: radii.md,
    borderWidth: 1,
    overflow: 'hidden',
  },
  summaryAccentBar: {
    width: 4,
    flexShrink: 0,
  },
  summaryBodyCol: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    gap: 8,
  },
  summaryText: {
    fontSize: 13.5,
    lineHeight: 20,
    ...typography.bodyMedium,
  },
  holidayChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  holidayReminderBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  holidayReminderLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  holidayChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
    borderWidth: 1,
    maxWidth: '100%',
  },
  holidayChipText: {
    fontSize: 11,
    fontWeight: '600',
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  kpiTile: {
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    gap: 4,
    minWidth: 0,
    flexGrow: 1,
  },
  kpiTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  kpiLabel: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  kpiValue: {
    fontSize: 20,
    fontVariant: ['tabular-nums'],
    ...typography.kpiValue,
  },
  kpiMeta: {
    fontSize: 11,
    fontWeight: '600',
  },
  miniBarTrack: {
    height: 5,
    borderRadius: radii.pill,
    overflow: 'hidden',
    marginTop: 4,
  },
  miniBarFill: {
    height: '100%',
    borderRadius: radii.pill,
  },
});

export default MonthlyReportBento;
