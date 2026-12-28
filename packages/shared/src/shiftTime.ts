/**
 * Helpers puros compartidos para horarios estándar de turnos 6×4,
 * cálculo exacto de duración (incluyendo cruce de medianoche 16:00–00:00 y 16:00–04:00),
 * extensiones de jornada y formateo de horas extras / CLP.
 */

export interface StandardShiftDefinition {
  slotKey: 'morning' | 'afternoon' | 'night';
  title: string;
  shortLabel: string;
  initial: 'M' | 'T' | 'N';
  startTime: string;
  endTime: string;
  durationMinutes: number;
  color: string;
}

export const STANDARD_SHIFTS_6X4: Record<
  'morning' | 'afternoon' | 'night',
  StandardShiftDefinition
> = {
  morning: {
    slotKey: 'morning',
    title: 'Turno Mañana',
    shortLabel: 'Mañana',
    initial: 'M',
    startTime: '08:00',
    endTime: '16:00',
    durationMinutes: 480,
    color: '#F59E0B',
  },
  afternoon: {
    slotKey: 'afternoon',
    title: 'Turno Tarde',
    shortLabel: 'Tarde',
    initial: 'T',
    startTime: '16:00',
    endTime: '00:00',
    durationMinutes: 480,
    color: '#FA6B6B',
  },
  night: {
    slotKey: 'night',
    title: 'Turno Noche',
    shortLabel: 'Noche',
    initial: 'N',
    startTime: '00:00',
    endTime: '08:00',
    durationMinutes: 480,
    color: '#7C3AED',
  },
};

export const LEGACY_6X4_SHIFT_TIMES = {
  morning: { startTime: '06:00', endTime: '14:00' },
  afternoon: { startTime: '14:00', endTime: '22:00' },
  night: { startTime: '22:00', endTime: '06:00' },
} as const;

const MINUTES_PER_DAY = 24 * 60;

/**
 * Parsea `HH:mm` a minutos desde las 00:00 (0..1439).
 */
export function parseClockToMinutes(hhmm?: string | null): number {
  if (!hhmm) return 0;
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return 0;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || m < 0 || m > 59) return 0;
  if (h === 24 && m === 0) return 0;
  if (h < 0 || h > 23) return 0;
  return h * 60 + m;
}

/**
 * Convierte minutos a formato `HH:mm` aplicando módulo 24h (ej. 1440 -> '00:00', -120 -> '22:00').
 */
export function minutesToClockWrapped(totalMinutes: number): string {
  const rounded = Math.round(totalMinutes);
  const normalized =
    ((rounded % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const hh = String(Math.floor(normalized / 60)).padStart(2, '0');
  const mm = String(normalized % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Calcula la duración en minutos de un turno `startTime -> endTime`.
 * Soporta cruce de medianoche y cierre exacto a las `00:00`:
 * - 08:00 -> 16:00 = 480 min (8h)
 * - 16:00 -> 00:00 = 480 min (8h)
 * - 16:00 -> 04:00 = 720 min (12h)
 * - 00:00 -> 08:00 = 480 min (8h)
 * - 22:00 -> 08:00 = 600 min (10h)
 */
export function computeShiftDurationMinutes(
  startTime?: string | null,
  endTime?: string | null
): number {
  if (!startTime || !endTime) return 0;
  const startMin = parseClockToMinutes(startTime);
  const endMin = parseClockToMinutes(endTime);
  if (endMin > startMin) {
    return endMin - startMin;
  }
  if (endMin < startMin) {
    return MINUTES_PER_DAY - startMin + endMin;
  }
  return 0;
}

/**
 * Calcula el nuevo horario de inicio/fin al extender un turno base antes o después.
 */
export function computeExtendedShiftTimes(
  baseStartTime: string,
  baseEndTime: string,
  extraMinutes: number,
  direction: 'after' | 'before' = 'after'
): { startTime: string; endTime: string } {
  const safeExtra = Math.max(0, Math.round(extraMinutes));
  if (safeExtra === 0) {
    return { startTime: baseStartTime, endTime: baseEndTime };
  }
  if (direction === 'before') {
    const startMin = parseClockToMinutes(baseStartTime);
    return {
      startTime: minutesToClockWrapped(startMin - safeExtra),
      endTime: baseEndTime,
    };
  }
  const endMin = parseClockToMinutes(baseEndTime);
  return {
    startTime: baseStartTime,
    endTime: minutesToClockWrapped(endMin + safeExtra),
  };
}

/**
 * Identifica si un título corresponde a Mañana, Tarde o Noche.
 */
export function detectStandardShiftSlot(
  rawTitle?: string | null
): 'morning' | 'afternoon' | 'night' | null {
  const normalized = (rawTitle ?? '')
    .replace(/^Turno\s+/i, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

  if (
    normalized.startsWith('manana') ||
    normalized === 'am' ||
    normalized === 'dia'
  ) {
    return 'morning';
  }
  if (normalized.startsWith('tarde') || normalized === 'pm') {
    return 'afternoon';
  }
  if (normalized.startsWith('noche') || normalized.startsWith('nocturno')) {
    return 'night';
  }
  return null;
}

/**
 * Formatea minutos extras de forma compacta (ej. `240` -> `+4h`, `90` -> `+1h 30m`).
 */
export function formatExtraMinutesLabel(
  extraMinutes: number,
  withPlusPrefix = true
): string {
  const safe = Math.max(0, Math.round(extraMinutes));
  const prefix = withPlusPrefix && safe > 0 ? '+' : '';
  if (safe === 0) return '0h';
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${prefix}${m}m`;
  if (m === 0) return `${prefix}${h}h`;
  return `${prefix}${h}h ${m}m`;
}

/**
 * Formatea minutos en horas decimales estilo es-CL (ej. `90` -> `1,5`, `240` -> `4`).
 */
export function formatExtraHoursDecimalEs(extraMinutes: number): string {
  const hours = Math.max(0, extraMinutes) / 60;
  if (Number.isInteger(hours)) {
    return String(hours);
  }
  return hours.toFixed(2).replace(/0$/, '').replace('.', ',');
}

/**
 * Formatea un monto entero en pesos chilenos (ej. `4608` -> `$4.608`).
 */
export function formatClpAmount(amount: number): string {
  const rounded = Math.round(Number.isFinite(amount) ? amount : 0);
  const sign = rounded < 0 ? '-' : '';
  const digits = String(Math.abs(rounded)).replace(
    /\B(?=(\d{3})+(?!\d))/g,
    '.'
  );
  return `${sign}$${digits}`;
}

/**
 * Indica si un `work_shift` tiene horas extras o fue modificado respecto a su turno base.
 */
export function isShiftModifiedOrExtra(block: {
  blockType?: string;
  shiftKind?: string | null;
  extraMinutes?: number | null;
}): boolean {
  if (block.blockType && block.blockType !== 'work_shift') {
    return false;
  }
  const kind = block.shiftKind ?? 'regular';
  return kind !== 'regular' || (block.extraMinutes ?? 0) > 0;
}

export interface SharedRotationCycleStep {
  index: number;
  code: string;
  label: string;
  slotKey: 'morning' | 'afternoon' | 'night' | 'rest';
}

export const SHARED_ROTATION_6X4_STEPS: readonly SharedRotationCycleStep[] = [
  { index: 0, code: 'M1', label: 'Mañana 1', slotKey: 'morning' },
  { index: 1, code: 'M2', label: 'Mañana 2', slotKey: 'morning' },
  { index: 2, code: 'T1', label: 'Tarde 1', slotKey: 'afternoon' },
  { index: 3, code: 'T2', label: 'Tarde 2', slotKey: 'afternoon' },
  { index: 4, code: 'N1', label: 'Noche 1', slotKey: 'night' },
  { index: 5, code: 'N2', label: 'Noche 2', slotKey: 'night' },
  { index: 6, code: 'L1', label: 'Libre 1', slotKey: 'rest' },
  { index: 7, code: 'L2', label: 'Libre 2', slotKey: 'rest' },
  { index: 8, code: 'L3', label: 'Libre 3', slotKey: 'rest' },
  { index: 9, code: 'L4', label: 'Libre 4', slotKey: 'rest' },
];

export interface LastRotation6x4State {
  lastDateKey: string;
  lastCycleDayIndex: number; // 0..9
  lastCycleStepCode: string; // M1..L4
  lastCycleStepLabel: string;
  nextStartDateKey: string;
  nextEndDateKey: string; // +364 días (365 días total)
  nextCycleStartDayIndex: number; // 0..9
  nextCycleStepCode: string;
  nextCycleStepLabel: string;
  morningColor: string;
  afternoonColor: string;
  nightColor: string;
  restColor: string;
  restEnabled: boolean;
  alertMinutesBefore: 0 | 15 | 60 | null;
}

function shiftIsoDateKeyUtc(dateKey: string, deltaDays: number): string {
  const [yStr, mStr, dStr] = dateKey.split('-');
  const dt = new Date(
    Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr) + Math.trunc(deltaDays))
  );
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface RotationBlockLike {
  deletedAt?: number | null;
  blockType: string;
  dateKey: string;
  title: string;
  startTime: string;
  endTime: string;
  color?: string | null;
  alertMinutesBefore?: number | null;
  locationOrLink?: string | null;
  shiftKind?: string | null;
  extraMinutes?: number | null;
  plannedTitle?: string | null;
}

/**
 * Detecta el último bloque perteneciente a la rotación 6×4 del usuario
 * e infiere automáticamente qué posición del ciclo (M1..L4) corresponde al día siguiente
 * para extender 1 año (365 días) en 1 toque sin perder continuidad.
 */
export function detectLastRotation6x4State(
  blocks: readonly RotationBlockLike[]
): LastRotation6x4State | null {
  const baseByDate = new Map<string, RotationBlockLike>();
  let latestMorningColor = STANDARD_SHIFTS_6X4.morning.color;
  let latestAfternoonColor = STANDARD_SHIFTS_6X4.afternoon.color;
  let latestNightColor = STANDARD_SHIFTS_6X4.night.color;
  let latestRestColor = '#059669';
  let hasAnyRestBlock = false;
  let latestAlert: 0 | 15 | 60 | null = 60;
  let latestShiftDateForMeta = '';

  for (const blk of blocks) {
    if (blk.deletedAt) continue;

    if (blk.blockType === 'break' && blk.locationOrLink === 'Descanso 6×4') {
      hasAnyRestBlock = true;
      if (blk.color) latestRestColor = blk.color;
      const existing = baseByDate.get(blk.dateKey);
      if (!existing || existing.blockType === 'break') {
        baseByDate.set(blk.dateKey, blk);
      }
      continue;
    }

    if (blk.blockType !== 'work_shift') continue;
    const kind = blk.shiftKind ?? 'regular';
    if (kind === 'extra_shift' || kind === 'double_shift') continue;

    const baseTitle = blk.plannedTitle || blk.title;
    const slot = detectStandardShiftSlot(baseTitle);
    const isRotationBlock =
      blk.locationOrLink === 'Rotación 6×4' || slot !== null;
    if (!isRotationBlock) continue;

    if (blk.dateKey >= latestShiftDateForMeta) {
      latestShiftDateForMeta = blk.dateKey;
      const av = blk.alertMinutesBefore;
      latestAlert = av === 0 || av === 15 || av === 60 ? av : null;
    }
    if (blk.color) {
      if (slot === 'morning') latestMorningColor = blk.color;
      else if (slot === 'afternoon') latestAfternoonColor = blk.color;
      else if (slot === 'night') latestNightColor = blk.color;
    }

    baseByDate.set(blk.dateKey, blk);
  }

  if (baseByDate.size === 0) {
    return null;
  }

  const sortedDates = Array.from(baseByDate.keys()).sort();
  const lastDateKey = sortedDates[sortedDates.length - 1]!;
  const lastBlock = baseByDate.get(lastDateKey)!;

  let lastCycleDayIndex = 9;
  if (lastBlock.blockType === 'break') {
    const restMatch = /\(([1-4])\/4\)/.exec(lastBlock.title);
    if (restMatch && restMatch[1]) {
      lastCycleDayIndex = 5 + Number(restMatch[1]); // 6..9
    } else {
      let consecutiveRest = 1;
      for (let back = 1; back <= 3; back += 1) {
        const prevKey = shiftIsoDateKeyUtc(lastDateKey, -back);
        if (baseByDate.get(prevKey)?.blockType === 'break') {
          consecutiveRest += 1;
        } else {
          break;
        }
      }
      lastCycleDayIndex = Math.min(9, 5 + consecutiveRest);
    }
  } else {
    const slot = detectStandardShiftSlot(lastBlock.plannedTitle || lastBlock.title);
    const baseIdx =
      slot === 'morning' ? 0 : slot === 'afternoon' ? 2 : slot === 'night' ? 4 : 0;
    const prevKey = shiftIsoDateKeyUtc(lastDateKey, -1);
    const prevBlock = baseByDate.get(prevKey);
    const prevSlot =
      prevBlock && prevBlock.blockType === 'work_shift'
        ? detectStandardShiftSlot(prevBlock.plannedTitle || prevBlock.title)
        : null;
    lastCycleDayIndex = prevSlot === slot ? baseIdx + 1 : baseIdx;
  }

  const nextCycleStartDayIndex = (lastCycleDayIndex + 1) % 10;
  const nextStartDateKey = shiftIsoDateKeyUtc(lastDateKey, 1);
  const nextEndDateKey = shiftIsoDateKeyUtc(nextStartDateKey, 364);
  const lastStep = SHARED_ROTATION_6X4_STEPS[lastCycleDayIndex]!;
  const nextStep = SHARED_ROTATION_6X4_STEPS[nextCycleStartDayIndex]!;

  return {
    lastDateKey,
    lastCycleDayIndex,
    lastCycleStepCode: lastStep.code,
    lastCycleStepLabel: lastStep.label,
    nextStartDateKey,
    nextEndDateKey,
    nextCycleStartDayIndex,
    nextCycleStepCode: nextStep.code,
    nextCycleStepLabel: nextStep.label,
    morningColor: latestMorningColor,
    afternoonColor: latestAfternoonColor,
    nightColor: latestNightColor,
    restColor: latestRestColor,
    restEnabled: hasAnyRestBlock,
    alertMinutesBefore: latestAlert,
  };
}

/**
 * Indica si un bloque laboral futuro usa el horario 6×4 legado (`06-14 / 14-22 / 22-06`)
 * y no ha sido modificado manualmente ni tiene horas extras.
 */
export function isLegacyUnmodifiedFutureShift(
  block: RotationBlockLike,
  todayKey: string
): boolean {
  if (block.deletedAt || block.blockType !== 'work_shift') return false;
  if (block.dateKey < todayKey) return false;
  if (isShiftModifiedOrExtra(block)) return false;

  const slot = detectStandardShiftSlot(block.title);
  if (!slot) return false;
  const legacy = LEGACY_6X4_SHIFT_TIMES[slot];
  return block.startTime === legacy.startTime && block.endTime === legacy.endTime;
}

export function countLegacyFutureShifts(
  blocks: readonly RotationBlockLike[],
  todayKey: string
): number {
  let count = 0;
  for (const blk of blocks) {
    if (isLegacyUnmodifiedFutureShift(blk, todayKey)) {
      count += 1;
    }
  }
  return count;
}
