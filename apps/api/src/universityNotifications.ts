import type { UniversityEvaluationStatus } from '@organiza/shared/schema';

export interface UniversityReminderCandidate {
  id: string;
  userId: string;
  courseId: string;
  title: string;
  status: UniversityEvaluationStatus;
  startDate: string;
  endDate: string;
  reminderEnabled: boolean;
  reminderTime: string;
  notifyLastDayEvening: boolean;
  timezone: string;
  lastNotifiedDate: string | null;
  lastEveningNotifiedDate: string | null;
  deletedAt: number | null;
  updatedAt: number;
}

export type UniversityReminderKind = 'morning' | 'last_day_evening';

export interface UniversityReminderTriggerDecision {
  kind: UniversityReminderKind;
  localDateKey: string;
  localTimeHHmm: string;
  daysRemaining: number;
  markBothDone: boolean;
}

const DEFAULT_TIMEZONE = 'America/Santiago';
const DEFAULT_REMINDER_TIME = '09:00';
const LAST_DAY_EVENING_TIME = '18:00';

const MONTH_SHORT_ES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
] as const;

export function normalizeReminderTimeHHmm(raw?: string | null): string {
  const clean = (raw ?? '').trim();
  if (/^([01]\d|2[0-3]):[0-5]\d$/.test(clean)) {
    return clean;
  }
  return DEFAULT_REMINDER_TIME;
}

export function getLocalDateAndTimeParts(
  epochMs: number,
  timeZone?: string | null
): { dateKey: string; timeHHmm: string } {
  const requestedTz = timeZone?.trim() || DEFAULT_TIMEZONE;
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: requestedTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
  } catch {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: DEFAULT_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
  }

  const parts = formatter.formatToParts(new Date(epochMs));
  const getPart = (type: string): string =>
    parts.find((p) => p.type === type)?.value ?? '00';

  const year = getPart('year');
  const month = getPart('month');
  const day = getPart('day');
  const rawHour = getPart('hour');
  const hour = rawHour === '24' ? '00' : rawHour;
  const minute = getPart('minute');

  return {
    dateKey: `${year}-${month}-${day}`,
    timeHHmm: `${hour}:${minute}`,
  };
}

export function diffDateKeysInDays(
  targetDateKey: string,
  baseDateKey: string
): number {
  const [ty, tm, td] = targetDateKey.split('-').map(Number);
  const [by, bm, bd] = baseDateKey.split('-').map(Number);
  const targetUtc = Date.UTC(ty || 2026, (tm || 1) - 1, td || 1);
  const baseUtc = Date.UTC(by || 2026, (bm || 1) - 1, bd || 1);
  return Math.round((targetUtc - baseUtc) / 86_400_000);
}

export function formatShortDateEs(dateKey: string): string {
  const [, mStr, dStr] = dateKey.split('-');
  const monthIdx = Math.max(0, Math.min(11, Number(mStr) - 1));
  const dayNum = Number(dStr) || 1;
  return `${dayNum} ${MONTH_SHORT_ES[monthIdx] ?? ''}`.trim();
}

/**
 * Determina si una evaluación universitaria debe disparar notificación en `epochMs`.
 * - Solo dispara si NO está completada (`pending` o `in_progress`), NO está eliminada y `reminderEnabled` está activo.
 * - Solo dispara dentro de su ventana inclusiva `[startDate, endDate]`.
 * - Dispara cada día a partir de `reminderTime` (default 09:00) una única vez por día (`lastNotifiedDate`).
 * - El último día (`localDateKey === endDate`) dispara además un refuerzo opcional a las 18:00 (`lastEveningNotifiedDate`).
 */
export function evaluateUniversityReminderTrigger(
  ev: UniversityReminderCandidate,
  epochMs: number
): UniversityReminderTriggerDecision | null {
  if (ev.deletedAt !== null && ev.deletedAt !== undefined) {
    return null;
  }
  if (ev.status === 'completed') {
    return null;
  }
  if (!ev.reminderEnabled) {
    return null;
  }
  if (!ev.startDate || !ev.endDate) {
    return null;
  }

  const effectiveEndDate = ev.endDate >= ev.startDate ? ev.endDate : ev.startDate;
  const { dateKey: localDateKey, timeHHmm: localTimeHHmm } =
    getLocalDateAndTimeParts(epochMs, ev.timezone);

  if (localDateKey < ev.startDate || localDateKey > effectiveEndDate) {
    return null;
  }

  const reminderTime = normalizeReminderTimeHHmm(ev.reminderTime);
  const isLastDay = localDateKey === effectiveEndDate;
  const daysRemaining = Math.max(0, diffDateKeysInDays(effectiveEndDate, localDateKey));

  // Disparo diario principal (default 09:00 AM)
  if (localTimeHHmm >= reminderTime && ev.lastNotifiedDate !== localDateKey) {
    if (
      isLastDay &&
      ev.notifyLastDayEvening &&
      reminderTime < LAST_DAY_EVENING_TIME &&
      localTimeHHmm >= LAST_DAY_EVENING_TIME &&
      ev.lastEveningNotifiedDate !== localDateKey
    ) {
      return {
        kind: 'last_day_evening',
        localDateKey,
        localTimeHHmm,
        daysRemaining,
        markBothDone: true,
      };
    }

    return {
      kind: 'morning',
      localDateKey,
      localTimeHHmm,
      daysRemaining,
      markBothDone: false,
    };
  }

  // Refuerzo opcional a las 18:00 el último día si sigue pendiente/en proceso
  if (
    isLastDay &&
    ev.notifyLastDayEvening &&
    reminderTime < LAST_DAY_EVENING_TIME &&
    localTimeHHmm >= LAST_DAY_EVENING_TIME &&
    ev.lastEveningNotifiedDate !== localDateKey
  ) {
    return {
      kind: 'last_day_evening',
      localDateKey,
      localTimeHHmm,
      daysRemaining: 0,
      markBothDone: false,
    };
  }

  return null;
}

export function buildUniversityPushMessage(params: {
  courseName: string;
  evaluationTitle: string;
  endDate: string;
  kind: UniversityReminderKind;
  daysRemaining: number;
}): { title: string; body: string } {
  const course = params.courseName.trim() || 'Universidad';
  const endShort = formatShortDateEs(params.endDate);

  if (params.kind === 'last_day_evening') {
    return {
      title: `⏰ Cierra hoy • ${course}`,
      body: `Recuerda realizar "${params.evaluationTitle}" antes de terminar el día (${endShort}).`,
    };
  }

  if (params.daysRemaining <= 0) {
    return {
      title: `🚨 Último día • ${course}`,
      body: `${params.evaluationTitle} — Cierra hoy ${endShort}.`,
    };
  }

  if (params.daysRemaining === 1) {
    return {
      title: `🎓 ${course} • Evaluación activa`,
      body: `${params.evaluationTitle} — Disponible hasta mañana ${endShort}.`,
    };
  }

  return {
    title: `🎓 ${course} • Evaluación activa`,
    body: `${params.evaluationTitle} — Disponible hasta el ${endShort} (quedan ${params.daysRemaining} días).`,
  };
}
