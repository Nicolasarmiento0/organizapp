/**
 * Helpers compartidos (App + API + Widget iOS) para:
 * - Normalización de etiquetas e iniciales de turnos 6×4 (M, T, N, L)
 * - Rangos de bloques multi-día (`dateKey` .. `endDateKey`)
 */

const ISO_DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDateKey(value?: string | null): value is string {
  return typeof value === 'string' && ISO_DATE_KEY_RE.test(value.trim());
}

/**
 * Limpia el prefijo "Turno " de una etiqueta de turno laboral.
 */
export function cleanShiftDisplayLabel(
  rawTitle: string,
  kind: 'shift' | 'rest' = 'shift'
): string {
  const trimmed = (rawTitle ?? '').trim();
  if (kind === 'rest') {
    const strippedRest = trimmed.replace(/^D[ií]a\s+/i, '').trim();
    return strippedRest || 'Libre';
  }
  const stripped = trimmed.replace(/^Turno\s+/i, '').trim();
  return stripped || trimmed || 'Turno';
}

/**
 * Resuelve la inicial de 1 letra para un turno o día libre:
 * - Mañana → M
 * - Tarde  → T
 * - Noche  → N
 * - Libre  → L
 * - Otros turnos personalizados → primera letra alfanumérica en mayúscula.
 */
export function resolveShiftInitial(
  rawTitle: string,
  kind: 'shift' | 'rest' = 'shift'
): string {
  if (kind === 'rest') {
    return 'L';
  }

  const label = cleanShiftDisplayLabel(rawTitle, kind);
  const normalized = label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

  if (normalized.startsWith('manana') || normalized === 'am' || normalized === 'dia') {
    return 'M';
  }
  if (normalized.startsWith('tarde') || normalized === 'pm') {
    return 'T';
  }
  if (normalized.startsWith('noche') || normalized.startsWith('nocturno')) {
    return 'N';
  }
  if (normalized.startsWith('libre') || normalized.startsWith('descanso')) {
    return 'L';
  }

  const match = normalized.match(/[a-z0-9]/i);
  if (match && match[0]) {
    return match[0].toUpperCase();
  }
  return 'T';
}

/**
 * Devuelve la fecha de fin efectiva de un WorkBlock (`dateKey` si es de un solo día).
 */
export function resolveEffectiveEndDateKey(
  dateKey: string,
  endDateKey?: string | null
): string {
  const cleanEnd = typeof endDateKey === 'string' ? endDateKey.trim() : '';
  if (isIsoDateKey(cleanEnd) && cleanEnd > dateKey) {
    return cleanEnd;
  }
  return dateKey;
}

/**
 * Sanitiza `endDateKey` antes de persistir: retorna `null` si el bloque dura solo 1 día.
 */
export function normalizeMultiDayEndDateKey(
  dateKey: string,
  endDateKey?: string | null
): string | null {
  const cleanEnd = typeof endDateKey === 'string' ? endDateKey.trim() : '';
  if (isIsoDateKey(cleanEnd) && cleanEnd > dateKey) {
    return cleanEnd;
  }
  return null;
}

/**
 * Indica si un WorkBlock abarca más de un día calendario.
 */
export function isMultiDayWorkBlock(block: {
  dateKey: string;
  endDateKey?: string | null;
}): boolean {
  return resolveEffectiveEndDateKey(block.dateKey, block.endDateKey) > block.dateKey;
}

/**
 * Comprueba si una fecha `targetDateKey` cae dentro del rango inclusivo del bloque.
 */
export function doesWorkBlockCoverDate(
  block: { dateKey: string; endDateKey?: string | null },
  targetDateKey: string
): boolean {
  const effectiveEnd = resolveEffectiveEndDateKey(block.dateKey, block.endDateKey);
  return targetDateKey >= block.dateKey && targetDateKey <= effectiveEnd;
}

/**
 * Diferencia inclusiva en días entre dos `YYYY-MM-DD` (ej. mismo día = 1).
 */
export function countInclusiveDateSpanDays(
  startDateKey: string,
  endDateKey: string
): number {
  const [sy, sm, sd] = startDateKey.split('-').map(Number);
  const [ey, em, ed] = endDateKey.split('-').map(Number);
  if (
    !Number.isFinite(sy) ||
    !Number.isFinite(sm) ||
    !Number.isFinite(sd) ||
    !Number.isFinite(ey) ||
    !Number.isFinite(em) ||
    !Number.isFinite(ed)
  ) {
    return 1;
  }
  const startUtc = Date.UTC(sy!, sm! - 1, sd!);
  const endUtc = Date.UTC(ey!, em! - 1, ed!);
  return Math.max(1, Math.round((endUtc - startUtc) / 86_400_000) + 1);
}
