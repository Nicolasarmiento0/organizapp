import type { NotePageRecord } from '@organiza/shared/schema';

export const NOTE_PIN_LENGTH = 4;
export const NOTE_PIN_CODE = '3312';
export const NOTE_PIN_LOCK_TAG = '__pin_lock__';

/**
 * Parsea el JSON de etiquetas de una nota devolviendo la lista cruda de strings.
 */
export function parseRawNoteTags(tagsJson?: string | null): string[] {
  if (!tagsJson) return [];
  try {
    const parsed = JSON.parse(tagsJson) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.filter((t): t is string => typeof t === 'string');
    }
  } catch {
    // JSON inválido: retorna lista vacía
  }
  return [];
}

/**
 * Determina si una nota está protegida con PIN de 4 dígitos.
 * Al persistirse dentro de `tags`, se sincroniza automáticamente con Cloudflare D1
 * en todos los dispositivos sin requerir migración de columnas.
 */
export function isNotePinLocked(
  page?: Pick<NotePageRecord, 'tags'> | null
): boolean {
  if (!page?.tags) return false;
  return parseRawNoteTags(page.tags).includes(NOTE_PIN_LOCK_TAG);
}

/**
 * Devuelve solo las etiquetas visibles para el usuario (ocultando el marcador interno de PIN).
 */
export function getVisibleNoteTags(tagsJson?: string | null): string[] {
  return parseRawNoteTags(tagsJson).filter((tag) => tag !== NOTE_PIN_LOCK_TAG);
}

/**
 * Activa o desactiva la bandera de protección por PIN preservando las etiquetas visibles.
 */
export function setNotePinLockedInTags(
  tagsJson: string | null | undefined,
  locked: boolean
): string {
  const visible = getVisibleNoteTags(tagsJson);
  const next = locked ? [...visible, NOTE_PIN_LOCK_TAG] : visible;
  return JSON.stringify(next);
}

/**
 * Actualiza las etiquetas visibles preservando si la nota estaba bloqueada con PIN.
 */
export function mergeTagsPreservingPinLock(
  nextVisibleTags: string[],
  existingTagsJson?: string | null
): string {
  const cleanVisible = nextVisibleTags.filter((tag) => tag !== NOTE_PIN_LOCK_TAG);
  const wasLocked = parseRawNoteTags(existingTagsJson).includes(NOTE_PIN_LOCK_TAG);
  return JSON.stringify(
    wasLocked ? [...cleanVisible, NOTE_PIN_LOCK_TAG] : cleanVisible
  );
}

/**
 * Verifica el PIN de 4 dígitos ingresado por el usuario.
 */
export function verifyNotePin(candidate: string): boolean {
  return candidate.trim() === NOTE_PIN_CODE;
}
