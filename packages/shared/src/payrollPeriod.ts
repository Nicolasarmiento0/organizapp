/**
 * Motor puro de períodos de nómina y tarifas de horas extras (Chile — 42 hrs/sem).
 *
 * Regla de continuidad:
 * - Cada mes M cierra en `endDateKey(M)` (por defecto día 28, editable mes a mes).
 * - Los días posteriores al cierre de M (ej. 29, 30, 31) entran automáticamente
 *   al período del mes siguiente M+1: `startDateKey(M+1) = endDateKey(M) + 1 día`.
 * - También se permite sobrescribir manualmente `startDateKey` en un mes específico
 *   (ej. si el primer mes de registro comienza el día 1).
 */

import type { PayrollSettingsRecord } from './schema';
import { isIsoDateKey } from './shiftInitials';

export const DEFAULT_PAYROLL_CUTOFF_DAY = 28;
export const DEFAULT_WEEKLY_HOURS_REGIME = 42;
export const DEFAULT_ORDINARY_HOURLY_RATE_CLP = 3072;
export const DEFAULT_OVERTIME_MULTIPLIER_PERCENT = 150; // 50% recargo -> $4.608

export interface PayrollCutoffOverride {
  startDateKey?: string;
  endDateKey: string;
}

export type PayrollCutoffOverridesMap = Record<string, PayrollCutoffOverride>;

export interface EffectivePayrollConfig {
  defaultCutoffDay: number;
  cutoffOverrides: PayrollCutoffOverridesMap;
  weeklyHoursRegime: number;
  ordinaryHourlyRate: number;
  overtimeMultiplierPercent: number;
  customOvertimeHourlyRate: number | null;
  effectiveOvertimeHourlyRate: number;
}

export interface ResolvedPayrollPeriod {
  monthKey: string; // YYYY-MM
  startDateKey: string; // YYYY-MM-DD (inclusivo)
  endDateKey: string; // YYYY-MM-DD (inclusivo)
  cutoffDay: number;
  isCustomStart: boolean;
  isCustomEnd: boolean;
}

function pad2(n: number): string {
  return String(Math.trunc(n)).padStart(2, '0');
}

function getDaysInUtcMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

export function parsePayrollMonthKey(
  monthKey: string
): { year: number; month1Based: number } | null {
  const m = /^(\d{4})-(\d{2})$/.exec(monthKey.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month1Based = Number(m[2]);
  if (
    !Number.isFinite(year) ||
    !Number.isFinite(month1Based) ||
    month1Based < 1 ||
    month1Based > 12
  ) {
    return null;
  }
  return { year, month1Based };
}

/**
 * Desplaza un `YYYY-MM` en `deltaMonths` meses (positivo o negativo).
 */
export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const parsed = parsePayrollMonthKey(monthKey);
  if (!parsed) return monthKey;
  const total = parsed.year * 12 + (parsed.month1Based - 1) + Math.trunc(deltaMonths);
  const nextYear = Math.floor(total / 12);
  const nextMonth = ((total % 12) + 12) % 12 + 1;
  return `${nextYear}-${pad2(nextMonth)}`;
}

/**
 * Suma o resta días calendario a una clave ISO `YYYY-MM-DD` en aritmética UTC determinística.
 */
export function addDaysToIsoDateKey(dateKey: string, deltaDays: number): string {
  if (!isIsoDateKey(dateKey)) return dateKey;
  const [yStr, mStr, dStr] = dateKey.split('-');
  const dt = new Date(
    Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr) + Math.trunc(deltaDays))
  );
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

/**
 * Parsea de forma segura `cutoffOverridesJson` a un diccionario sanitizado por `YYYY-MM`.
 */
export function parsePayrollCutoffOverrides(
  rawJson?: string | null
): PayrollCutoffOverridesMap {
  if (!rawJson) return {};
  try {
    const parsed = JSON.parse(rawJson) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const clean: PayrollCutoffOverridesMap = {};
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (!parsePayrollMonthKey(key) || !val || typeof val !== 'object') {
        continue;
      }
      const rec = val as { startDateKey?: unknown; endDateKey?: unknown };
      if (typeof rec.endDateKey !== 'string' || !isIsoDateKey(rec.endDateKey)) {
        continue;
      }
      const entry: PayrollCutoffOverride = {
        endDateKey: rec.endDateKey.trim(),
      };
      if (
        typeof rec.startDateKey === 'string' &&
        isIsoDateKey(rec.startDateKey) &&
        rec.startDateKey.trim() <= entry.endDateKey
      ) {
        entry.startDateKey = rec.startDateKey.trim();
      }
      clean[key] = entry;
    }
    return clean;
  } catch {
    return {};
  }
}

/**
 * Resuelve la configuración efectiva de nómina y tarifas a partir del registro del usuario
 * (aplicando valores por defecto cuando no existe configuración guardada).
 */
export function resolveEffectivePayrollConfig(
  record?: Partial<PayrollSettingsRecord> | null
): EffectivePayrollConfig {
  const rawCutoff = Number(record?.defaultCutoffDay);
  const defaultCutoffDay =
    Number.isFinite(rawCutoff) && rawCutoff >= 1 && rawCutoff <= 31
      ? Math.trunc(rawCutoff)
      : DEFAULT_PAYROLL_CUTOFF_DAY;

  const rawWeekly = Number(record?.weeklyHoursRegime);
  const weeklyHoursRegime =
    Number.isFinite(rawWeekly) && rawWeekly >= 1 && rawWeekly <= 60
      ? Math.trunc(rawWeekly)
      : DEFAULT_WEEKLY_HOURS_REGIME;

  const rawOrdinary = Number(record?.ordinaryHourlyRate);
  const ordinaryHourlyRate =
    Number.isFinite(rawOrdinary) && rawOrdinary >= 0
      ? Math.round(rawOrdinary)
      : DEFAULT_ORDINARY_HOURLY_RATE_CLP;

  const rawMultiplier = Number(record?.overtimeMultiplierPercent);
  const overtimeMultiplierPercent =
    Number.isFinite(rawMultiplier) && rawMultiplier >= 100 && rawMultiplier <= 400
      ? Math.round(rawMultiplier)
      : DEFAULT_OVERTIME_MULTIPLIER_PERCENT;

  const rawCustom =
    record?.customOvertimeHourlyRate !== null &&
    record?.customOvertimeHourlyRate !== undefined
      ? Number(record.customOvertimeHourlyRate)
      : null;
  const customOvertimeHourlyRate =
    rawCustom !== null && Number.isFinite(rawCustom) && rawCustom > 0
      ? Math.round(rawCustom)
      : null;

  const effectiveOvertimeHourlyRate =
    customOvertimeHourlyRate ??
    Math.round((ordinaryHourlyRate * overtimeMultiplierPercent) / 100);

  return {
    defaultCutoffDay,
    cutoffOverrides: parsePayrollCutoffOverrides(record?.cutoffOverridesJson),
    weeklyHoursRegime,
    ordinaryHourlyRate,
    overtimeMultiplierPercent,
    customOvertimeHourlyRate,
    effectiveOvertimeHourlyRate,
  };
}

/**
 * Calcula el monto estimado en CLP para una cantidad de minutos extras.
 */
export function computeOvertimePayClp(
  extraMinutes: number,
  overtimeHourlyRate: number
): number {
  const safeMins = Math.max(0, Number.isFinite(extraMinutes) ? extraMinutes : 0);
  const safeRate = Math.max(0, Number.isFinite(overtimeHourlyRate) ? overtimeHourlyRate : 0);
  return Math.round((safeMins / 60) * safeRate);
}

/**
 * Resuelve la fecha de cierre (`endDateKey`) de un mes `YYYY-MM`.
 */
export function resolvePayrollEndDateForMonth(
  monthKey: string,
  config: EffectivePayrollConfig
): { endDateKey: string; cutoffDay: number; isCustomEnd: boolean } {
  const override = config.cutoffOverrides[monthKey];
  if (override && isIsoDateKey(override.endDateKey)) {
    const cutoffDay = Number(override.endDateKey.slice(8, 10)) || config.defaultCutoffDay;
    return {
      endDateKey: override.endDateKey,
      cutoffDay,
      isCustomEnd: true,
    };
  }

  const parsed = parsePayrollMonthKey(monthKey);
  if (!parsed) {
    return {
      endDateKey: `${monthKey}-${pad2(config.defaultCutoffDay)}`,
      cutoffDay: config.defaultCutoffDay,
      isCustomEnd: false,
    };
  }

  const maxDay = getDaysInUtcMonth(parsed.year, parsed.month1Based);
  const clampedDay = Math.min(config.defaultCutoffDay, maxDay);
  return {
    endDateKey: `${parsed.year}-${pad2(parsed.month1Based)}-${pad2(clampedDay)}`,
    cutoffDay: clampedDay,
    isCustomEnd: false,
  };
}

/**
 * Resuelve el período laboral completo (`startDateKey .. endDateKey`) para un mes `YYYY-MM`.
 * Garantiza continuidad sin días perdidos: `startDateKey(M) = endDateKey(M - 1) + 1 día`,
 * salvo que el usuario haya definido manualmente `startDateKey` para ese mes.
 */
export function resolvePayrollPeriodForMonth(
  monthKey: string,
  config: EffectivePayrollConfig
): ResolvedPayrollPeriod {
  const endInfo = resolvePayrollEndDateForMonth(monthKey, config);
  const override = config.cutoffOverrides[monthKey];

  if (
    override?.startDateKey &&
    isIsoDateKey(override.startDateKey) &&
    override.startDateKey <= endInfo.endDateKey
  ) {
    return {
      monthKey,
      startDateKey: override.startDateKey,
      endDateKey: endInfo.endDateKey,
      cutoffDay: endInfo.cutoffDay,
      isCustomStart: true,
      isCustomEnd: endInfo.isCustomEnd,
    };
  }

  const prevMonthKey = shiftMonthKey(monthKey, -1);
  const prevEnd = resolvePayrollEndDateForMonth(prevMonthKey, config);
  let startDateKey = addDaysToIsoDateKey(prevEnd.endDateKey, 1);

  if (startDateKey > endInfo.endDateKey) {
    startDateKey = `${monthKey}-01`;
  }

  return {
    monthKey,
    startDateKey,
    endDateKey: endInfo.endDateKey,
    cutoffDay: endInfo.cutoffDay,
    isCustomStart: false,
    isCustomEnd: endInfo.isCustomEnd,
  };
}

/**
 * Devuelve el período laboral ACTIVO para una fecha `localDateKey` (`YYYY-MM-DD`).
 * Ejemplo: con cierre día 28, el `2026-03-29` ya pertenece al período activo de `2026-04`
 * (`2026-03-29` .. `2026-04-28`).
 */
export function resolveActivePayrollPeriodForDate(
  localDateKey: string,
  config: EffectivePayrollConfig
): ResolvedPayrollPeriod {
  const safeKey = isIsoDateKey(localDateKey)
    ? localDateKey
    : new Date().toISOString().slice(0, 10);
  const currentMonthKey = safeKey.slice(0, 7);
  const currentPeriod = resolvePayrollPeriodForMonth(currentMonthKey, config);

  if (safeKey > currentPeriod.endDateKey) {
    return resolvePayrollPeriodForMonth(shiftMonthKey(currentMonthKey, 1), config);
  }
  if (safeKey < currentPeriod.startDateKey) {
    return resolvePayrollPeriodForMonth(shiftMonthKey(currentMonthKey, -1), config);
  }
  return currentPeriod;
}

/**
 * Devuelve los períodos de meses que ya alcanzaron su fecha de cierre en `localDateKey`
 * (mes en curso si ya llegó a su cierre, más mes anterior si aún no existiera reporte).
 */
export function getClosedPayrollPeriodForDate(
  localDateKey: string,
  config: EffectivePayrollConfig
): { due: boolean; period: ResolvedPayrollPeriod } {
  const safeKey = isIsoDateKey(localDateKey)
    ? localDateKey
    : new Date().toISOString().slice(0, 10);
  const currentMonthKey = safeKey.slice(0, 7);
  const currentPeriod = resolvePayrollPeriodForMonth(currentMonthKey, config);
  return {
    due: safeKey >= currentPeriod.endDateKey,
    period: currentPeriod,
  };
}
