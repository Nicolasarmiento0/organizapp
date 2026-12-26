import type { NotePageRecord } from '@organiza/shared/schema';
import { createLocalId } from '../../db/seedData';
import type { NoteBlock } from './noteBlocks';

export interface NotePageCover {
  type: 'gradient' | 'color' | 'image';
  value: string;
  positionY?: number; // 0..100
  imageKey?: string;
}

export interface NotePageIconStyle {
  kind: 'vector' | 'emoji' | 'image';
  value: string;
  color?: string;
  imageKey?: string;
}

export type NotePagePropertyType =
  | 'status'
  | 'date'
  | 'select'
  | 'multi_select'
  | 'checkbox'
  | 'number'
  | 'url'
  | 'course_ref';

export type NotePagePropertyValue = string | string[] | number | boolean | null;

export interface NotePageProperty {
  id: string;
  name: string;
  type: NotePagePropertyType;
  value: NotePagePropertyValue;
  options?: string[];
}

export interface NotePageMeta {
  cover?: NotePageCover | null;
  iconStyle?: NotePageIconStyle | null;
  fullWidth?: boolean;
  pageKind?: 'page' | 'hub' | 'database';
  properties?: NotePageProperty[];
  showSubpagesFooter?: boolean;
}

export interface NoteDocumentV2 {
  version: 2;
  meta: NotePageMeta;
  blocks: NoteBlock[];
}

export interface NoteCoverPreset {
  id: string;
  label: string;
  type: 'gradient' | 'color';
  value: string;
  primary: string;
  secondary: string;
  accent?: string;
  cssGradient: string;
}

export const NOTE_COVER_PRESETS: readonly NoteCoverPreset[] = [
  {
    id: 'amber-campus',
    label: 'Campus Ámbar',
    type: 'gradient',
    value: 'amber-campus',
    primary: '#F97316',
    secondary: '#FDBA74',
    accent: '#EA580C',
    cssGradient: 'linear-gradient(135deg, #EA580C 0%, #F97316 48%, #FDBA74 100%)',
  },
  {
    id: 'coral-sunset',
    label: 'Coral Organiza',
    type: 'gradient',
    value: 'coral-sunset',
    primary: '#FA6B6B',
    secondary: '#FCA5A5',
    accent: '#E11D48',
    cssGradient: 'linear-gradient(135deg, #FA6B6B 0%, #F43F5E 52%, #FDBA74 100%)',
  },
  {
    id: 'titanium-slate',
    label: 'Titanio Grafito',
    type: 'gradient',
    value: 'titanium-slate',
    primary: '#1E2430',
    secondary: '#475569',
    accent: '#0F172A',
    cssGradient: 'linear-gradient(135deg, #0F172A 0%, #334155 58%, #64748B 100%)',
  },
  {
    id: 'ocean-dusk',
    label: 'Océano Profundo',
    type: 'gradient',
    value: 'ocean-dusk',
    primary: '#2563EB',
    secondary: '#38BDF8',
    accent: '#1E3A8A',
    cssGradient: 'linear-gradient(135deg, #1E3A8A 0%, #2563EB 50%, #38BDF8 100%)',
  },
  {
    id: 'emerald-mist',
    label: 'Bosque Sereno',
    type: 'gradient',
    value: 'emerald-mist',
    primary: '#059669',
    secondary: '#6EE7B7',
    accent: '#065F46',
    cssGradient: 'linear-gradient(135deg, #065F46 0%, #10B981 55%, #A7F3D0 100%)',
  },
  {
    id: 'violet-aurora',
    label: 'Aurora Índigo',
    type: 'gradient',
    value: 'violet-aurora',
    primary: '#7C3AED',
    secondary: '#C084FC',
    accent: '#4C1D95',
    cssGradient: 'linear-gradient(135deg, #4C1D95 0%, #7C3AED 52%, #C084FC 100%)',
  },
  {
    id: 'warm-sand',
    label: 'Arena Papel',
    type: 'gradient',
    value: 'warm-sand',
    primary: '#E7E0D6',
    secondary: '#D6CCC2',
    accent: '#B08968',
    cssGradient: 'linear-gradient(135deg, #F5EFE6 0%, #E6D5C3 55%, #D5BDAF 100%)',
  },
  {
    id: 'rose-quartz',
    label: 'Cuarzo Rosa',
    type: 'gradient',
    value: 'rose-quartz',
    primary: '#EC4899',
    secondary: '#F9A8D4',
    accent: '#BE185D',
    cssGradient: 'linear-gradient(135deg, #BE185D 0%, #EC4899 52%, #FBCFE8 100%)',
  },
  {
    id: 'solid-obsidian',
    label: 'Obsidiana',
    type: 'color',
    value: '#181B22',
    primary: '#181B22',
    secondary: '#181B22',
    cssGradient: '#181B22',
  },
  {
    id: 'solid-stone',
    label: 'Piedra Clara',
    type: 'color',
    value: '#E8E6E1',
    primary: '#E8E6E1',
    secondary: '#E8E6E1',
    cssGradient: '#E8E6E1',
  },
];

export function resolveCoverPreset(value?: string | null): NoteCoverPreset | null {
  if (!value) return null;
  return NOTE_COVER_PRESETS.find((p) => p.id === value || p.value === value) ?? null;
}

export interface NoteIconColorOption {
  id: string;
  label: string;
  hex: string | undefined; // undefined = heredado del tema
}

export const NOTE_ICON_COLORS: readonly NoteIconColorOption[] = [
  { id: 'default', label: 'Neutro', hex: undefined },
  { id: 'orange', label: 'Naranja', hex: '#EA580C' },
  { id: 'coral', label: 'Coral', hex: '#FA6B6B' },
  { id: 'amber', label: 'Ámbar', hex: '#D97706' },
  { id: 'emerald', label: 'Verde', hex: '#10B981' },
  { id: 'blue', label: 'Azul', hex: '#2563EB' },
  { id: 'indigo', label: 'Índigo', hex: '#6366F1' },
  { id: 'purple', label: 'Morado', hex: '#9333EA' },
  { id: 'pink', label: 'Rosa', hex: '#DB2777' },
  { id: 'slate', label: 'Grafito', hex: '#64748B' },
];

export type NoteBlockColorId =
  | 'default'
  | 'gray'
  | 'coral'
  | 'orange'
  | 'amber'
  | 'emerald'
  | 'blue'
  | 'purple';

export const NOTE_BLOCK_COLORS: Record<
  NoteBlockColorId,
  {
    label: string;
    swatch: string;
    bgLight: string;
    bgDark: string;
    borderLight: string;
    borderDark: string;
  }
> = {
  default: {
    label: 'Sin fondo',
    swatch: 'transparent',
    bgLight: 'transparent',
    bgDark: 'transparent',
    borderLight: 'transparent',
    borderDark: 'transparent',
  },
  gray: {
    label: 'Gris',
    swatch: '#94A3B8',
    bgLight: 'rgba(100, 116, 139, 0.08)',
    bgDark: 'rgba(148, 163, 184, 0.11)',
    borderLight: 'rgba(100, 116, 139, 0.16)',
    borderDark: 'rgba(148, 163, 184, 0.18)',
  },
  coral: {
    label: 'Coral',
    swatch: '#FA6B6B',
    bgLight: 'rgba(250, 107, 107, 0.09)',
    bgDark: 'rgba(250, 107, 107, 0.14)',
    borderLight: 'rgba(250, 107, 107, 0.22)',
    borderDark: 'rgba(250, 107, 107, 0.26)',
  },
  orange: {
    label: 'Naranja',
    swatch: '#EA580C',
    bgLight: 'rgba(234, 88, 12, 0.09)',
    bgDark: 'rgba(249, 115, 22, 0.14)',
    borderLight: 'rgba(234, 88, 12, 0.20)',
    borderDark: 'rgba(249, 115, 22, 0.24)',
  },
  amber: {
    label: 'Ámbar',
    swatch: '#D97706',
    bgLight: 'rgba(217, 119, 6, 0.09)',
    bgDark: 'rgba(245, 158, 11, 0.14)',
    borderLight: 'rgba(217, 119, 6, 0.20)',
    borderDark: 'rgba(245, 158, 11, 0.24)',
  },
  emerald: {
    label: 'Verde',
    swatch: '#10B981',
    bgLight: 'rgba(16, 185, 129, 0.09)',
    bgDark: 'rgba(16, 185, 129, 0.14)',
    borderLight: 'rgba(16, 185, 129, 0.20)',
    borderDark: 'rgba(16, 185, 129, 0.24)',
  },
  blue: {
    label: 'Azul',
    swatch: '#2563EB',
    bgLight: 'rgba(37, 99, 235, 0.09)',
    bgDark: 'rgba(59, 130, 246, 0.14)',
    borderLight: 'rgba(37, 99, 235, 0.20)',
    borderDark: 'rgba(59, 130, 246, 0.24)',
  },
  purple: {
    label: 'Morado',
    swatch: '#9333EA',
    bgLight: 'rgba(147, 51, 234, 0.09)',
    bgDark: 'rgba(168, 85, 247, 0.14)',
    borderLight: 'rgba(147, 51, 234, 0.20)',
    borderDark: 'rgba(168, 85, 247, 0.24)',
  },
};

export const NOTE_EMOJI_GROUPS: readonly {
  id: string;
  label: string;
  emojis: readonly string[];
}[] = [
  {
    id: 'study',
    label: 'Estudio & Trabajo',
    emojis: ['🎓', '📚', '📝', '📅', '💻', '🧠', '🔬', '📐', '📊', '🗂️', '💼', '🎯'],
  },
  {
    id: 'org',
    label: 'Workspace',
    emojis: ['🏠', '📌', '⭐', '🔥', '⚡', '💡', '🚀', '✅', '🔖', '🧭', '🛠️', '🔒'],
  },
  {
    id: 'life',
    label: 'Vida & Hobbies',
    emojis: ['🌿', '☕', '🏋️', '✈️', '💰', '🎵', '🎬', '🍳', '❤️', '🐾', '📸', '🎮'],
  },
];

export const PAGE_PROPERTY_STATUS_OPTIONS = [
  'Borrador',
  'En curso',
  'Revisar',
  'Listo',
  'Archivado',
] as const;

export const PAGE_PROPERTY_TEMPLATES: readonly {
  type: NotePagePropertyType;
  label: string;
  defaultName: string;
}[] = [
  { type: 'status', label: 'Estado', defaultName: 'Estado' },
  { type: 'date', label: 'Fecha', defaultName: 'Fecha' },
  { type: 'course_ref', label: 'Ramo Universidad', defaultName: 'Ramo' },
  { type: 'select', label: 'Prioridad / Select', defaultName: 'Prioridad' },
  { type: 'multi_select', label: 'Etiquetas', defaultName: 'Etiquetas' },
  { type: 'url', label: 'Enlace', defaultName: 'Enlace' },
  { type: 'checkbox', label: 'Casilla', defaultName: 'Revisado' },
  { type: 'number', label: 'Número / Nota', defaultName: 'Valor' },
];

export function createPageProperty(
  type: NotePagePropertyType,
  customName?: string
): NotePageProperty {
  const tpl = PAGE_PROPERTY_TEMPLATES.find((t) => t.type === type);
  const name = customName?.trim() || tpl?.defaultName || 'Propiedad';

  switch (type) {
    case 'status':
      return {
        id: createLocalId(),
        name,
        type,
        value: 'En curso',
        options: [...PAGE_PROPERTY_STATUS_OPTIONS],
      };
    case 'select':
      return {
        id: createLocalId(),
        name,
        type,
        value: 'Media',
        options: ['Alta', 'Media', 'Baja'],
      };
    case 'multi_select':
      return {
        id: createLocalId(),
        name,
        type,
        value: [],
      };
    case 'checkbox':
      return {
        id: createLocalId(),
        name,
        type,
        value: false,
      };
    case 'date': {
      const now = new Date();
      const iso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      return {
        id: createLocalId(),
        name,
        type,
        value: iso,
      };
    }
    case 'course_ref':
      return {
        id: createLocalId(),
        name,
        type,
        value: null,
      };
    case 'number':
      return {
        id: createLocalId(),
        name,
        type,
        value: null,
      };
    case 'url':
    default:
      return {
        id: createLocalId(),
        name,
        type: 'url',
        value: '',
      };
  }
}

export function isNoteDocumentV2(value: unknown): value is NoteDocumentV2 {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (value as { version?: unknown }).version === 2 &&
    Array.isArray((value as { blocks?: unknown }).blocks)
  );
}

export function parseNoteMeta(
  page?: Pick<NotePageRecord, 'blocksJson'> | null
): NotePageMeta {
  if (!page?.blocksJson) return {};
  try {
    const parsed = JSON.parse(page.blocksJson) as unknown;
    if (isNoteDocumentV2(parsed) && parsed.meta && typeof parsed.meta === 'object') {
      return parsed.meta;
    }
  } catch {
    // Fallback a meta vacío
  }
  return {};
}

export function encodeFallbackPageIcon(
  iconStyle?: NotePageIconStyle | null,
  currentIcon?: string
): string {
  if (!iconStyle) return currentIcon || 'FileText';
  if (iconStyle.kind === 'vector') {
    return iconStyle.value || 'FileText';
  }
  if (iconStyle.kind === 'emoji') {
    return `emoji:${iconStyle.value}`;
  }
  return currentIcon && !currentIcon.startsWith('emoji:') ? currentIcon : 'Gallery';
}

export function resolveEffectivePageIconStyle(
  page?: Pick<NotePageRecord, 'icon' | 'blocksJson'> | null
): NotePageIconStyle {
  if (!page) {
    return { kind: 'vector', value: 'FileText' };
  }
  const meta = parseNoteMeta(page);
  if (meta.iconStyle && meta.iconStyle.value) {
    return meta.iconStyle;
  }
  if (page.icon && page.icon.startsWith('emoji:')) {
    const emoji = page.icon.slice(6).trim();
    if (emoji) return { kind: 'emoji', value: emoji };
  }
  return {
    kind: 'vector',
    value: page.icon || 'FileText',
  };
}

export function serializeDocumentV2Json(
  meta: NotePageMeta,
  blocks: NoteBlock[]
): string {
  const payload: NoteDocumentV2 = {
    version: 2,
    meta,
    blocks,
  };
  return JSON.stringify(payload);
}

export function extractFirstVisualFromPage(
  page?: Pick<NotePageRecord, 'blocksJson' | 'contentMarkdown'> | null
): { kind: 'cover'; cover: NotePageCover } | { kind: 'image'; url: string } | null {
  if (!page) return null;
  const meta = parseNoteMeta(page);
  if (meta.cover) {
    return { kind: 'cover', cover: meta.cover };
  }
  if (page.blocksJson) {
    try {
      const parsed = JSON.parse(page.blocksJson) as unknown;
      const rawBlocks = isNoteDocumentV2(parsed)
        ? parsed.blocks
        : Array.isArray(parsed)
          ? (parsed as NoteBlock[])
          : [];
      const findImg = (list: NoteBlock[]): string | null => {
        for (const b of list) {
          if (b.type === 'image' && b.imageUrl) return b.imageUrl;
          if (b.type === 'gallery' && b.galleryItems?.length) {
            const first = b.galleryItems.find((item) => Boolean(item.url));
            if (first?.url) return first.url;
          }
          if (b.children?.length) {
            const nested = findImg(b.children);
            if (nested) return nested;
          }
          if (b.columns?.length) {
            for (const col of b.columns) {
              const nested = findImg(col);
              if (nested) return nested;
            }
          }
        }
        return null;
      };
      const found = findImg(rawBlocks);
      if (found) return { kind: 'image', url: found };
    } catch {
      // ignore
    }
  }
  return null;
}
