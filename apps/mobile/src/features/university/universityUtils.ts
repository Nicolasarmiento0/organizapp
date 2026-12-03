import type {
  UniversityCourseColor,
  UniversityCourseRecord,
  UniversityEvaluationRecord,
  UniversityEvaluationStatus,
} from '@organiza/shared/schema';
import { getTodayDateKey } from '../../db/client';

export type UniversityViewMode = 'board' | 'calendar';
export type UniversityStatusFilter = 'all' | 'pending' | 'in_progress' | 'active_today' | 'completed';

export interface CourseColorTokens {
  key: UniversityCourseColor;
  label: string;
  swatch: string;
  columnBgLight: string;
  columnBgDark: string;
  columnBorderLight: string;
  columnBorderDark: string;
  pillBgLight: string;
  pillBgDark: string;
  pillTextLight: string;
  pillTextDark: string;
}

/**
 * Paleta suave estilo Notion (inspirada en la captura: rosa, ámbar, arena, durazno + azul, esmeralda, púrpura)
 * calibrada tanto para Titanium Light como para Titanium Dark.
 */
export const UNIVERSITY_COURSE_COLORS: Record<
  UniversityCourseColor,
  CourseColorTokens
> = {
  rose: {
    key: 'rose',
    label: 'Rosa',
    swatch: '#E26D7A',
    columnBgLight: '#FDF2F2',
    columnBgDark: 'rgba(226, 109, 122, 0.08)',
    columnBorderLight: 'rgba(226, 109, 122, 0.22)',
    columnBorderDark: 'rgba(226, 109, 122, 0.24)',
    pillBgLight: '#FADAD8',
    pillBgDark: 'rgba(226, 109, 122, 0.22)',
    pillTextLight: '#6E2B32',
    pillTextDark: '#F8B4BC',
  },
  amber: {
    key: 'amber',
    label: 'Ámbar',
    swatch: '#D99B26',
    columnBgLight: '#FBF7E9',
    columnBgDark: 'rgba(217, 155, 38, 0.08)',
    columnBorderLight: 'rgba(217, 155, 38, 0.24)',
    columnBorderDark: 'rgba(217, 155, 38, 0.24)',
    pillBgLight: '#F4E3B2',
    pillBgDark: 'rgba(217, 155, 38, 0.22)',
    pillTextLight: '#6A4D0D',
    pillTextDark: '#F5D38A',
  },
  sand: {
    key: 'sand',
    label: 'Arena',
    swatch: '#9B8269',
    columnBgLight: '#F7F3EF',
    columnBgDark: 'rgba(168, 146, 122, 0.09)',
    columnBorderLight: 'rgba(155, 130, 105, 0.22)',
    columnBorderDark: 'rgba(168, 146, 122, 0.24)',
    pillBgLight: '#E8DFD6',
    pillBgDark: 'rgba(168, 146, 122, 0.22)',
    pillTextLight: '#564536',
    pillTextDark: '#DFCFC0',
  },
  peach: {
    key: 'peach',
    label: 'Durazno',
    swatch: '#D97B48',
    columnBgLight: '#FCF3EB',
    columnBgDark: 'rgba(217, 123, 72, 0.08)',
    columnBorderLight: 'rgba(217, 123, 72, 0.24)',
    columnBorderDark: 'rgba(217, 123, 72, 0.24)',
    pillBgLight: '#F6DCC6',
    pillBgDark: 'rgba(217, 123, 72, 0.22)',
    pillTextLight: '#6E3B1D',
    pillTextDark: '#F5BFA0',
  },
  blue: {
    key: 'blue',
    label: 'Azul',
    swatch: '#3B82F6',
    columnBgLight: '#EFF6FF',
    columnBgDark: 'rgba(59, 130, 246, 0.09)',
    columnBorderLight: 'rgba(59, 130, 246, 0.22)',
    columnBorderDark: 'rgba(59, 130, 246, 0.24)',
    pillBgLight: '#DBEAFE',
    pillBgDark: 'rgba(59, 130, 246, 0.22)',
    pillTextLight: '#1E40AF',
    pillTextDark: '#93C5FD',
  },
  emerald: {
    key: 'emerald',
    label: 'Verde',
    swatch: '#10B981',
    columnBgLight: '#ECFDF5',
    columnBgDark: 'rgba(16, 185, 129, 0.08)',
    columnBorderLight: 'rgba(16, 185, 129, 0.22)',
    columnBorderDark: 'rgba(16, 185, 129, 0.24)',
    pillBgLight: '#D1FAE5',
    pillBgDark: 'rgba(16, 185, 129, 0.22)',
    pillTextLight: '#065F46',
    pillTextDark: '#6EE7B7',
  },
  purple: {
    key: 'purple',
    label: 'Violeta',
    swatch: '#8B5CF6',
    columnBgLight: '#F5F3FF',
    columnBgDark: 'rgba(139, 92, 246, 0.09)',
    columnBorderLight: 'rgba(139, 92, 246, 0.22)',
    columnBorderDark: 'rgba(139, 92, 246, 0.24)',
    pillBgLight: '#EDE9FE',
    pillBgDark: 'rgba(139, 92, 246, 0.22)',
    pillTextLight: '#5B21B6',
    pillTextDark: '#C4B5FD',
  },
};

export const UNIVERSITY_COLOR_LIST: CourseColorTokens[] = [
  UNIVERSITY_COURSE_COLORS.rose,
  UNIVERSITY_COURSE_COLORS.amber,
  UNIVERSITY_COURSE_COLORS.sand,
  UNIVERSITY_COURSE_COLORS.peach,
  UNIVERSITY_COURSE_COLORS.blue,
  UNIVERSITY_COURSE_COLORS.emerald,
  UNIVERSITY_COURSE_COLORS.purple,
];

export function resolveCoursePalette(
  color: UniversityCourseColor,
  isDark: boolean
): {
  swatch: string;
  columnBg: string;
  columnBorder: string;
  pillBg: string;
  pillText: string;
} {
  const token = UNIVERSITY_COURSE_COLORS[color] ?? UNIVERSITY_COURSE_COLORS.sand;
  return {
    swatch: token.swatch,
    columnBg: isDark ? token.columnBgDark : token.columnBgLight,
    columnBorder: isDark ? token.columnBorderDark : token.columnBorderLight,
    pillBg: isDark ? token.pillBgDark : token.pillBgLight,
    pillText: isDark ? token.pillTextDark : token.pillTextLight,
  };
}

export interface EvaluationStatusMeta {
  key: UniversityEvaluationStatus;
  label: string;
  dotColor: string;
  bgLight: string;
  bgDark: string;
  textLight: string;
  textDark: string;
}

export const UNIVERSITY_STATUS_META: Record<
  UniversityEvaluationStatus,
  EvaluationStatusMeta
> = {
  pending: {
    key: 'pending',
    label: 'Pendiente',
    dotColor: '#E15252',
    bgLight: '#FDE8E8',
    bgDark: 'rgba(250, 107, 107, 0.18)',
    textLight: '#9B2226',
    textDark: '#FCA5A5',
  },
  in_progress: {
    key: 'in_progress',
    label: 'En proceso',
    dotColor: '#D98A1A',
    bgLight: '#FEF3C7',
    bgDark: 'rgba(217, 155, 38, 0.20)',
    textLight: '#92400E',
    textDark: '#FCD34D',
  },
  completed: {
    key: 'completed',
    label: 'Completado',
    dotColor: '#2E9B66',
    bgLight: '#DCFCE7',
    bgDark: 'rgba(63, 185, 132, 0.18)',
    textLight: '#166534',
    textDark: '#6EE7B7',
  },
};

export const UNIVERSITY_STATUS_ORDER: UniversityEvaluationStatus[] = [
  'pending',
  'in_progress',
  'completed',
];

export function getNextEvaluationStatus(
  current: UniversityEvaluationStatus
): UniversityEvaluationStatus {
  if (current === 'pending') return 'in_progress';
  if (current === 'in_progress') return 'completed';
  return 'pending';
}

export function resolveStatusVisuals(
  status: UniversityEvaluationStatus,
  isDark: boolean
): { label: string; dotColor: string; bg: string; text: string } {
  const meta = UNIVERSITY_STATUS_META[status] ?? UNIVERSITY_STATUS_META.pending;
  return {
    label: meta.label,
    dotColor: meta.dotColor,
    bg: isDark ? meta.bgDark : meta.bgLight,
    text: isDark ? meta.textDark : meta.textLight,
  };
}

const MONTHS_LONG_ES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const;

const MONTHS_SHORT_ES = [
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

export const MONTHS_TITLE_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

export const WEEKDAYS_SHORT_ES = [
  'Lun',
  'Mar',
  'Mié',
  'Jue',
  'Vie',
  'Sáb',
  'Dom',
] as const;

export interface UniversityCalendarDayCell {
  dateKey: string;
  dayNumber: number;
  inCurrentMonth: boolean;
}

export function buildCalendarMonthGrid(
  year: number,
  monthIndex: number
): UniversityCalendarDayCell[] {
  const firstDay = new Date(year, monthIndex, 1);
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const startOffset = (firstDay.getDay() + 6) % 7;
  const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

  const cells: UniversityCalendarDayCell[] = [];
  for (let i = 0; i < totalCells; i += 1) {
    const dayOffset = i - startOffset + 1;
    const dt = new Date(year, monthIndex, dayOffset);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    cells.push({
      dateKey: `${y}-${m}-${d}`,
      dayNumber: dt.getDate(),
      inCurrentMonth: dt.getMonth() === monthIndex && dt.getFullYear() === year,
    });
  }
  return cells;
}

export function isValidDateKey(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(y, mo - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d;
}

export function normalizeTimeHHmm(value: string): string | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function isValidTimeHHmm(value: string): boolean {
  return /^([01]\d|2[0-3]):([0-5]\d)$/.test(value.trim());
}

export function diffDateKeys(targetKey: string, baseKey: string): number {
  const [ty, tm, td] = targetKey.split('-').map(Number);
  const [by, bm, bd] = baseKey.split('-').map(Number);
  const targetMs = Date.UTC(ty || 2026, (tm || 1) - 1, td || 1);
  const baseMs = Date.UTC(by || 2026, (bm || 1) - 1, bd || 1);
  return Math.round((targetMs - baseMs) / 86_400_000);
}

export function addDaysKey(baseKey: string, deltaDays: number): string {
  const [y, m, d] = baseKey.split('-').map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + deltaDays);
  return getTodayDateKey(dt);
}

export function formatLongDateEs(dateKey: string): string {
  const [yStr, mStr, dStr] = dateKey.split('-');
  const day = Number(dStr) || 1;
  const monthIdx = Math.max(0, Math.min(11, Number(mStr) - 1));
  const year = Number(yStr) || new Date().getFullYear();
  return `${day} de ${MONTHS_LONG_ES[monthIdx]} de ${year}`;
}

export function formatShortDateEs(dateKey: string): string {
  const [, mStr, dStr] = dateKey.split('-');
  const day = Number(dStr) || 1;
  const monthIdx = Math.max(0, Math.min(11, Number(mStr) - 1));
  return `${day} ${MONTHS_SHORT_ES[monthIdx]}`;
}

export function formatMediumDateEs(dateKey: string): string {
  if (!isValidDateKey(dateKey)) return dateKey;
  const [yStr, mStr, dStr] = dateKey.split('-');
  const day = Number(dStr) || 1;
  const monthIdx = Math.max(0, Math.min(11, Number(mStr) - 1));
  return `${day} ${MONTHS_SHORT_ES[monthIdx]} ${yStr}`;
}

export function formatEvaluationRangeNotion(
  startDate: string,
  endDate: string,
  compact = false
): string {
  const effectiveEnd = endDate >= startDate ? endDate : startDate;
  if (compact) {
    if (startDate === effectiveEnd) {
      return formatShortDateEs(startDate);
    }
    return `${formatShortDateEs(startDate)} → ${formatShortDateEs(effectiveEnd)}`;
  }

  if (startDate === effectiveEnd) {
    return formatLongDateEs(startDate);
  }
  return `${formatLongDateEs(startDate)} → ${formatLongDateEs(effectiveEnd)}`;
}

export type EvaluationTemporalKind =
  | 'completed'
  | 'active_today'
  | 'upcoming'
  | 'overdue';

export interface EvaluationTemporalInfo {
  kind: EvaluationTemporalKind;
  daysRemaining: number;
  daysUntilStart: number;
  isLastDay: boolean;
  badgeLabel: string;
  /**
   * Color del texto de fecha respetando la paleta Titanium + Rojo Coral (#FA6B6B):
   * - `coral`: vigente hoy o próxima (pendiente / en proceso)
   * - `danger`: vencida o último día urgente
   * - `muted`: completada
   */
  dateTone: 'coral' | 'danger' | 'muted';
}

export function getEvaluationTemporalInfo(
  ev: Pick<UniversityEvaluationRecord, 'status' | 'startDate' | 'endDate'>,
  todayKey: string = getTodayDateKey()
): EvaluationTemporalInfo {
  const effectiveEnd = ev.endDate >= ev.startDate ? ev.endDate : ev.startDate;
  const daysUntilStart = diffDateKeys(ev.startDate, todayKey);
  const daysRemaining = diffDateKeys(effectiveEnd, todayKey);

  if (ev.status === 'completed') {
    return {
      kind: 'completed',
      daysRemaining,
      daysUntilStart,
      isLastDay: false,
      badgeLabel: 'Realizada',
      dateTone: 'muted',
    };
  }

  if (todayKey >= ev.startDate && todayKey <= effectiveEnd) {
    const isLastDay = daysRemaining === 0;
    const badgeLabel = isLastDay
      ? 'Cierra hoy'
      : daysRemaining === 1
        ? 'Queda 1 día'
        : `Quedan ${daysRemaining} días`;
    return {
      kind: 'active_today',
      daysRemaining,
      daysUntilStart: 0,
      isLastDay,
      badgeLabel,
      dateTone: isLastDay ? 'danger' : 'coral',
    };
  }

  if (todayKey < ev.startDate) {
    const badgeLabel =
      daysUntilStart === 1 ? 'Abre mañana' : `Abre en ${daysUntilStart}d`;
    return {
      kind: 'upcoming',
      daysRemaining,
      daysUntilStart,
      isLastDay: false,
      badgeLabel,
      dateTone: 'coral',
    };
  }

  const overdueDays = Math.abs(daysRemaining);
  return {
    kind: 'overdue',
    daysRemaining,
    daysUntilStart,
    isLastDay: false,
    badgeLabel:
      overdueDays === 1 ? 'Venció ayer' : `Venció hace ${overdueDays}d`,
    dateTone: 'danger',
  };
}

export function getDeviceTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && tz.includes('/')) {
      return tz;
    }
  } catch {
    // Fallback
  }
  return 'America/Santiago';
}

/**
 * Plantilla rápida opcional (Sugerencia #7): los 4 ramos base editables estilo la captura de Notion.
 */
export const STARTER_UNIVERSITY_COURSES: ReadonlyArray<{
  name: string;
  color: UniversityCourseColor;
}> = [
  { name: 'Práctica Laboral', color: 'rose' },
  { name: 'INTERNET OF THINGS', color: 'amber' },
  { name: 'CLOUD', color: 'sand' },
  { name: 'ANÁLISIS DE DATOS', color: 'peach' },
];

export interface UniversityCourseSummary {
  course: UniversityCourseRecord;
  evaluations: UniversityEvaluationRecord[];
  totalCount: number;
  completedCount: number;
  pendingCount: number;
  activeTodayCount: number;
}
