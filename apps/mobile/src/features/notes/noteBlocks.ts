import type { NotePageRecord } from '@organiza/shared/schema';
import { createLocalId } from '../../db/seedData';
import {
  createDefaultDatabase,
  type DatabaseViewType,
  type NoteEmbeddedDatabase,
} from './database/noteDatabaseTypes';
import {
  isNoteDocumentV2,
  serializeDocumentV2Json,
  type NoteBlockColorId,
  type NotePageIconStyle,
  type NotePageMeta,
} from './noteDocument';

export type NoteBlockType =
  | 'paragraph'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'checklist'
  | 'callout'
  | 'quote'
  | 'code'
  | 'divider'
  | 'image'
  | 'gallery'
  | 'toggle'
  | 'columns'
  | 'table'
  | 'page_link'
  | 'database'
  | 'live_widget';

export type CalloutTone = 'idea' | 'info' | 'warning' | 'focus';

export type ImageUploadStatus = 'uploading' | 'r2' | 'local';

export type LiveWidgetKind =
  | 'university_board'
  | 'university_calendar'
  | 'upcoming_events'
  | 'today_tasks'
  | 'habits_today';

export interface NoteLiveWidgetConfig {
  kind: LiveWidgetKind;
  title?: string;
  daysAhead?: number;
  courseId?: string | null;
}

export interface NoteGalleryItem {
  id: string;
  url: string;
  key?: string;
  caption?: string;
  sizeKb?: number;
  status?: ImageUploadStatus;
}

export interface NoteBlock {
  id: string;
  type: NoteBlockType;
  text: string;
  checked?: boolean;
  tone?: CalloutTone;
  language?: string;
  blockColor?: NoteBlockColorId;
  iconStyle?: NotePageIconStyle | null;
  linkedTaskId?: string | null;
  imageUrl?: string;
  imageKey?: string;
  imageSizeKb?: number;
  imageStatus?: ImageUploadStatus;
  imageWidthPercent?: 45 | 70 | 100;
  imageAlign?: 'left' | 'center';
  caption?: string;
  galleryItems?: NoteGalleryItem[];
  isOpen?: boolean;
  isCollapsed?: boolean;
  children?: NoteBlock[];
  columns?: NoteBlock[][];
  tableRows?: string[][];
  tableHeader?: boolean;
  linkedPageId?: string | null;
  linkedPageTitle?: string;
  database?: NoteEmbeddedDatabase;
  liveWidget?: NoteLiveWidgetConfig;
}

export type SlashBlockCategory = 'basic' | 'structure' | 'media' | 'organiza';

export interface SlashBlockCommand {
  id: string;
  type: NoteBlockType;
  category: SlashBlockCategory;
  slash: string;
  label: string;
  hint: string;
  columnCount?: 2 | 3;
  databaseView?: DatabaseViewType;
  liveWidgetKind?: LiveWidgetKind;
}

export const SLASH_COMMAND_CATEGORIES: readonly {
  id: SlashBlockCategory;
  label: string;
}[] = [
  { id: 'basic', label: 'Básicos' },
  { id: 'structure', label: 'Estructura' },
  { id: 'media', label: 'Multimedia' },
  { id: 'organiza', label: 'Bases & Organiza' },
];

export const SLASH_BLOCK_COMMANDS: readonly SlashBlockCommand[] = [
  { id: 'paragraph', type: 'paragraph', category: 'basic', slash: '/texto', label: 'Texto', hint: 'Párrafo limpio' },
  { id: 'h1', type: 'h1', category: 'basic', slash: '/h1', label: 'Título H1', hint: 'Atajo: # ' },
  { id: 'h2', type: 'h2', category: 'basic', slash: '/h2', label: 'Subtítulo H2', hint: 'Atajo: ## ' },
  { id: 'h3', type: 'h3', category: 'basic', slash: '/h3', label: 'Sección H3', hint: 'Atajo: ### ' },
  { id: 'checklist', type: 'checklist', category: 'basic', slash: '/check', label: 'Checklist', hint: 'Atajo: - [ ] ' },
  { id: 'quote', type: 'quote', category: 'basic', slash: '/cita', label: 'Cita', hint: 'Atajo: " ' },
  { id: 'callout', type: 'callout', category: 'basic', slash: '/callout', label: 'Callout', hint: 'Atajo: > ' },
  { id: 'code', type: 'code', category: 'basic', slash: '/code', label: 'Código', hint: 'Atajo: ```' },
  { id: 'divider', type: 'divider', category: 'basic', slash: '/sep', label: 'Separador', hint: 'Atajo: ---' },

  { id: 'toggle', type: 'toggle', category: 'structure', slash: '/toggle', label: 'Desplegable (Toggle)', hint: 'Contenido colapsable' },
  { id: 'columns_2', type: 'columns', category: 'structure', slash: '/2col', label: '2 Columnas', hint: 'Diseño lado a lado', columnCount: 2 },
  { id: 'columns_3', type: 'columns', category: 'structure', slash: '/3col', label: '3 Columnas', hint: 'Panel de 3 columnas', columnCount: 3 },
  { id: 'table', type: 'table', category: 'structure', slash: '/tabla', label: 'Tabla simple', hint: 'Filas y columnas editables' },
  { id: 'page_link', type: 'page_link', category: 'structure', slash: '/subpagina', label: 'Enlace / Subpágina', hint: 'Atajo: [[Página]]' },

  { id: 'image', type: 'image', category: 'media', slash: '/imagen', label: 'Imagen', hint: 'R2 · tamaño ajustable y zoom' },
  { id: 'gallery', type: 'gallery', category: 'media', slash: '/galeria', label: 'Galería de imágenes', hint: 'Cuadrícula de fotos en la página' },

  { id: 'db_table', type: 'database', category: 'organiza', slash: '/db', label: 'Base de datos (Tabla)', hint: 'Tabla · Kanban · Galería · Calendario', databaseView: 'table' },
  { id: 'db_board', type: 'database', category: 'organiza', slash: '/kanban', label: 'Tablero Kanban', hint: 'Base de datos en columnas', databaseView: 'board' },
  { id: 'db_gallery', type: 'database', category: 'organiza', slash: '/galeria-db', label: 'Base Galería', hint: 'Tarjetas con portada y propiedades', databaseView: 'gallery' },
  { id: 'db_calendar', type: 'database', category: 'organiza', slash: '/calendario-db', label: 'Base Calendario', hint: 'Calendario mensual por fechas', databaseView: 'calendar' },
  { id: 'live_uni_board', type: 'live_widget', category: 'organiza', slash: '/universidad', label: 'Universidad en vivo', hint: 'Tablero y Calendario de tus ramos', liveWidgetKind: 'university_board' },
  { id: 'live_events', type: 'live_widget', category: 'organiza', slash: '/eventos', label: 'Próximos eventos', hint: 'Calendario y evaluaciones en vivo', liveWidgetKind: 'upcoming_events' },
  { id: 'live_tasks', type: 'live_widget', category: 'organiza', slash: '/tareas', label: 'Tareas / Hoy', hint: 'Recordatorios interactivos en vivo', liveWidgetKind: 'today_tasks' },
  { id: 'live_habits', type: 'live_widget', category: 'organiza', slash: '/habitos', label: 'Hábitos de hoy', hint: 'Check-in de hábitos en vivo', liveWidgetKind: 'habits_today' },
];

export const CALLOUT_TONE_ORDER: readonly CalloutTone[] = [
  'idea',
  'info',
  'warning',
  'focus',
];

const VALID_BLOCK_TYPES: ReadonlySet<NoteBlockType> = new Set([
  'paragraph',
  'h1',
  'h2',
  'h3',
  'checklist',
  'callout',
  'quote',
  'code',
  'divider',
  'image',
  'gallery',
  'toggle',
  'columns',
  'table',
  'page_link',
  'database',
  'live_widget',
]);

export function getNextCalloutTone(current?: CalloutTone): CalloutTone {
  const idx = current ? CALLOUT_TONE_ORDER.indexOf(current) : -1;
  return CALLOUT_TONE_ORDER[(idx + 1) % CALLOUT_TONE_ORDER.length] ?? 'idea';
}

export function createBlock(
  type: NoteBlockType,
  partial: Partial<NoteBlock> = {}
): NoteBlock {
  const base: NoteBlock = {
    id: partial.id ?? createLocalId(),
    type,
    text: partial.text ?? '',
    checked: type === 'checklist' ? Boolean(partial.checked) : partial.checked,
    tone: type === 'callout' ? partial.tone ?? 'idea' : partial.tone,
    language: type === 'code' ? partial.language ?? 'ts' : partial.language,
    blockColor: partial.blockColor,
    iconStyle: partial.iconStyle ?? undefined,
    linkedTaskId: partial.linkedTaskId ?? null,
    imageUrl: partial.imageUrl,
    imageKey: partial.imageKey,
    imageSizeKb: partial.imageSizeKb,
    imageStatus: partial.imageStatus,
    imageWidthPercent:
      type === 'image' ? (partial.imageWidthPercent ?? 100) : partial.imageWidthPercent,
    imageAlign:
      type === 'image' ? (partial.imageAlign ?? 'center') : partial.imageAlign,
    caption: partial.caption,
    isCollapsed:
      type === 'h1' || type === 'h2' || type === 'h3'
        ? Boolean(partial.isCollapsed)
        : partial.isCollapsed,
  };

  if (type === 'gallery') {
    base.galleryItems = Array.isArray(partial.galleryItems) ? partial.galleryItems : [];
  }

  if (type === 'toggle') {
    base.isOpen = partial.isOpen ?? true;
    base.children =
      Array.isArray(partial.children) && partial.children.length > 0
        ? partial.children
        : [createBlock('paragraph', { text: '' })];
  }

  if (type === 'columns') {
    if (Array.isArray(partial.columns) && partial.columns.length >= 2) {
      base.columns = partial.columns.map((col) =>
        Array.isArray(col) && col.length > 0 ? col : [createBlock('paragraph', { text: '' })]
      );
    } else {
      base.columns = [
        [createBlock('paragraph', { text: '' })],
        [createBlock('paragraph', { text: '' })],
      ];
    }
  }

  if (type === 'table') {
    base.tableHeader = partial.tableHeader ?? true;
    base.tableRows =
      Array.isArray(partial.tableRows) && partial.tableRows.length > 0
        ? partial.tableRows
        : [
            ['Columna 1', 'Columna 2', 'Columna 3'],
            ['', '', ''],
            ['', '', ''],
          ];
  }

  if (type === 'page_link') {
    base.linkedPageId = partial.linkedPageId ?? null;
    base.linkedPageTitle = partial.linkedPageTitle ?? partial.text ?? '';
  }

  if (type === 'database') {
    base.database = partial.database ?? createDefaultDatabase('generic', 'table');
  }

  if (type === 'live_widget') {
    base.liveWidget = partial.liveWidget ?? {
      kind: 'upcoming_events',
      title: 'Próximos eventos',
      daysAhead: 14,
    };
  }

  return base;
}

export function createBlockFromSlashCommand(cmd: SlashBlockCommand): NoteBlock {
  if (cmd.type === 'columns') {
    const count = cmd.columnCount ?? 2;
    return createBlock('columns', {
      columns: Array.from({ length: count }, () => [createBlock('paragraph', { text: '' })]),
    });
  }
  if (cmd.type === 'database') {
    return createBlock('database', {
      database: createDefaultDatabase('generic', cmd.databaseView ?? 'table'),
    });
  }
  if (cmd.type === 'live_widget') {
    const kind = cmd.liveWidgetKind ?? 'upcoming_events';
    const titleMap: Record<LiveWidgetKind, string> = {
      university_board: 'Universidad en vivo',
      university_calendar: 'Calendario Académico',
      upcoming_events: 'Próximos eventos',
      today_tasks: 'Tareas y Hoy',
      habits_today: 'Hábitos de hoy',
    };
    return createBlock('live_widget', {
      liveWidget: {
        kind,
        title: titleMap[kind],
        daysAhead: 14,
      },
    });
  }
  return createBlock(cmd.type);
}

function normalizeRawBlock(raw: unknown): NoteBlock {
  const item = (raw && typeof raw === 'object' ? raw : {}) as Partial<NoteBlock>;
  const type: NoteBlockType =
    item.type && VALID_BLOCK_TYPES.has(item.type) ? item.type : 'paragraph';

  const normalizedChildren = Array.isArray(item.children)
    ? item.children.map(normalizeRawBlock)
    : undefined;
  const normalizedColumns = Array.isArray(item.columns)
    ? item.columns.map((col) =>
        Array.isArray(col) && col.length > 0
          ? col.map(normalizeRawBlock)
          : [createBlock('paragraph', { text: '' })]
      )
    : undefined;

  return createBlock(type, {
    ...item,
    children: normalizedChildren,
    columns: normalizedColumns,
  });
}

/**
 * Convierte Markdown estándar a bloques híbridos ligeros.
 */
export function parseMarkdownToBlocks(markdown: string): NoteBlock[] {
  const normalized = (markdown ?? '').replace(/\r\n/g, '\n');
  if (!normalized.trim()) {
    return [createBlock('paragraph', { text: '' })];
  }

  const lines = normalized.split('\n');
  const blocks: NoteBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (trimmed.startsWith('```')) {
      const language = trimmed.slice(3).trim() || 'text';
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !(lines[i] ?? '').trim().startsWith('```')) {
        codeLines.push(lines[i] ?? '');
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push(
        createBlock('code', {
          text: codeLines.join('\n'),
          language,
        })
      );
      continue;
    }

    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      blocks.push(createBlock('divider'));
      i += 1;
      continue;
    }

    const imageMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imageMatch) {
      const caption = imageMatch[1] ?? '';
      const imageUrl = imageMatch[2] ?? '';
      blocks.push(
        createBlock('image', {
          caption,
          text: caption,
          imageUrl,
          imageStatus: imageUrl.startsWith('data:') ? 'local' : 'r2',
        })
      );
      i += 1;
      continue;
    }

    if (line.startsWith('### ')) {
      blocks.push(createBlock('h3', { text: line.slice(4) }));
      i += 1;
      continue;
    }
    if (line.startsWith('## ')) {
      blocks.push(createBlock('h2', { text: line.slice(3) }));
      i += 1;
      continue;
    }
    if (line.startsWith('# ')) {
      blocks.push(createBlock('h1', { text: line.slice(2) }));
      i += 1;
      continue;
    }

    const checkMatch = line.match(/^\s*[-*]\s+\[([ xX])\]\s*(.*)$/);
    if (checkMatch) {
      blocks.push(
        createBlock('checklist', {
          checked: (checkMatch[1] ?? '').toLowerCase() === 'x',
          text: checkMatch[2] ?? '',
        })
      );
      i += 1;
      continue;
    }

    if (line.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && (lines[i] ?? '').startsWith('>')) {
        quoteLines.push((lines[i] ?? '').replace(/^>\s?/, ''));
        i += 1;
      }
      let joined = quoteLines.join('\n').trim();
      let tone: CalloutTone = 'idea';
      const toneMatch = joined.match(/^\[!(idea|info|warning|focus)\]\s*/i);
      if (toneMatch) {
        tone = (toneMatch[1] ?? 'idea').toLowerCase() as CalloutTone;
        joined = joined.slice(toneMatch[0].length);
        blocks.push(createBlock('callout', { text: joined, tone }));
      } else {
        blocks.push(createBlock('callout', { text: joined, tone: 'idea' }));
      }
      continue;
    }

    const bulletText = line.startsWith('- ') ? `• ${line.slice(2)}` : line;
    blocks.push(createBlock('paragraph', { text: bulletText }));
    i += 1;
  }

  return blocks.length > 0 ? blocks : [createBlock('paragraph', { text: '' })];
}

export function serializeBlocksToMarkdown(blocks: NoteBlock[]): string {
  const parts: string[] = [];

  for (const block of blocks) {
    switch (block.type) {
      case 'h1':
        parts.push(`# ${block.text}`);
        break;
      case 'h2':
        parts.push(`## ${block.text}`);
        break;
      case 'h3':
        parts.push(`### ${block.text}`);
        break;
      case 'checklist':
        parts.push(`- [${block.checked ? 'x' : ' '}] ${block.text}`);
        break;
      case 'quote': {
        const body = block.text
          .split('\n')
          .map((l) => `> ${l}`)
          .join('\n');
        parts.push(body);
        break;
      }
      case 'callout': {
        const prefix = block.tone && block.tone !== 'idea' ? `[!${block.tone}] ` : '';
        const body = `${prefix}${block.text}`
          .split('\n')
          .map((l) => `> ${l}`)
          .join('\n');
        parts.push(body);
        break;
      }
      case 'code':
        parts.push(`\`\`\`${block.language || ''}\n${block.text}\n\`\`\``);
        break;
      case 'image':
        if (block.imageUrl) {
          const cap = (block.caption ?? block.text ?? '').trim();
          parts.push(`![${cap}](${block.imageUrl})`);
        }
        break;
      case 'gallery':
        if (block.galleryItems?.length) {
          const lines = block.galleryItems
            .filter((item) => Boolean(item.url))
            .map((item) => `![${item.caption ?? ''}](${item.url})`);
          if (lines.length > 0) parts.push(lines.join('\n'));
        }
        break;
      case 'toggle': {
        const childMd = block.children?.length
          ? serializeBlocksToMarkdown(block.children)
          : '';
        parts.push(
          childMd ? `▸ ${block.text}\n${childMd}` : `▸ ${block.text}`
        );
        break;
      }
      case 'columns': {
        if (block.columns?.length) {
          const cols = block.columns
            .map((col) => serializeBlocksToMarkdown(col))
            .filter(Boolean);
          if (cols.length > 0) parts.push(cols.join('\n\n'));
        }
        break;
      }
      case 'table': {
        const rows = block.tableRows ?? [];
        if (rows.length > 0) {
          const mdLines = rows.map(
            (row) => `| ${row.map((c) => c.replace(/\|/g, '\\|')).join(' | ')} |`
          );
          if (block.tableHeader && rows[0]) {
            const sep = `| ${rows[0].map(() => '---').join(' | ')} |`;
            mdLines.splice(1, 0, sep);
          }
          parts.push(mdLines.join('\n'));
        }
        break;
      }
      case 'page_link':
        parts.push(`[[${block.linkedPageTitle || block.text || 'Página'}]]`);
        break;
      case 'database': {
        const db = block.database;
        if (db) {
          const rowTitles = db.rows
            .map((r) => `- ${r.title || 'Sin título'}`)
            .join('\n');
          parts.push(`### ${db.title}${rowTitles ? `\n${rowTitles}` : ''}`);
        }
        break;
      }
      case 'live_widget': {
        const label = block.liveWidget?.title || 'Bloque Organiza';
        parts.push(`[${label}]`);
        break;
      }
      case 'divider':
        parts.push('---');
        break;
      case 'paragraph':
      default:
        parts.push(block.text);
        break;
    }
  }

  return parts.join('\n\n');
}

export const LEGACY_PLACEHOLDER_BODY =
  'Escribe ideas, checklists o documentación...';

export const LEGACY_PLACEHOLDER_TITLES = new Set([
  'Nueva Subpágina',
  'Nueva Página',
]);

const TEXT_BEARING_BLOCK_TYPES = new Set<NoteBlockType>([
  'paragraph',
  'h1',
  'h2',
  'h3',
  'checklist',
  'callout',
  'quote',
]);

function normalizeLegacyComparisonText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/…/g, '...')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const LEGACY_PLACEHOLDER_BODIES = new Set([
  'escribe ideas, checklists o documentacion...',
  'escribe tus ideas o documentacion en 0 ms...',
  'escribe tus ideas o documentacion...',
]);

const LEGACY_PLACEHOLDER_TITLES_NORMALIZED = new Set([
  'nueva subpagina',
  'nueva pagina',
  'nueva pagina markdown',
  'pagina sin titulo',
]);

export function isLegacyPlaceholderBody(text: string): boolean {
  const normalized = normalizeLegacyComparisonText(text);
  return Boolean(normalized) && LEGACY_PLACEHOLDER_BODIES.has(normalized);
}

export function isLegacyPlaceholderTitle(text: string): boolean {
  const normalized = normalizeLegacyComparisonText(text);
  return Boolean(normalized) && LEGACY_PLACEHOLDER_TITLES_NORMALIZED.has(normalized);
}

function isLegacyPlaceholderHeadingText(text: string): boolean {
  const withoutHeadingPrefix = text.replace(/^#+\s*/, '');
  return isLegacyPlaceholderTitle(withoutHeadingPrefix);
}

export function sanitizeLegacyPlaceholderBlocks(
  blocks: NoteBlock[]
): NoteBlock[] {
  const clearedFlags: boolean[] = [];
  const processed: NoteBlock[] = blocks.map((block) => {
    if (!TEXT_BEARING_BLOCK_TYPES.has(block.type)) {
      clearedFlags.push(false);
      return block;
    }

    if (isLegacyPlaceholderBody(block.text)) {
      clearedFlags.push(true);
      return { ...block, text: '' };
    }

    if (block.type === 'paragraph' && block.text.includes('\n')) {
      const lines = block.text.split('\n');
      const remaining = lines.filter((line) => !isLegacyPlaceholderBody(line));
      if (remaining.length !== lines.length) {
        const joined = remaining.join('\n').trim();
        clearedFlags.push(joined.length === 0);
        return { ...block, text: joined };
      }
    }

    clearedFlags.push(false);
    return block;
  });

  let startIdx = 0;
  while (startIdx < processed.length) {
    let probe = startIdx;
    while (
      probe < processed.length &&
      processed[probe]?.type === 'paragraph' &&
      !processed[probe]!.text.trim()
    ) {
      probe += 1;
    }
    const candidate = processed[probe];
    if (
      candidate &&
      (candidate.type === 'h1' || candidate.type === 'paragraph') &&
      isLegacyPlaceholderHeadingText(candidate.text)
    ) {
      startIdx = probe + 1;
      continue;
    }
    break;
  }

  let cleaned = processed.slice(startIdx);
  let cleanedFlags = clearedFlags.slice(startIdx);

  const hasRemainingContent = cleaned.some(
    (b) =>
      b.type === 'divider' ||
      b.type === 'image' ||
      b.type === 'gallery' ||
      b.type === 'toggle' ||
      b.type === 'columns' ||
      b.type === 'table' ||
      b.type === 'page_link' ||
      b.type === 'database' ||
      b.type === 'live_widget' ||
      b.text.trim().length > 0
  );

  if (hasRemainingContent) {
    cleaned = cleaned.filter((_, idx) => !cleanedFlags[idx]);
  }

  return cleaned.length > 0
    ? cleaned
    : [createBlock('paragraph', { text: '' })];
}

export function parseDocumentForPage(
  page: Pick<NotePageRecord, 'blocksJson' | 'contentMarkdown'>
): { meta: NotePageMeta; blocks: NoteBlock[]; isV2: boolean } {
  if (page.blocksJson) {
    try {
      const parsed = JSON.parse(page.blocksJson) as unknown;
      if (isNoteDocumentV2(parsed)) {
        const blocks =
          parsed.blocks.length > 0
            ? parsed.blocks.map(normalizeRawBlock)
            : [createBlock('paragraph', { text: '' })];
        return {
          meta: parsed.meta && typeof parsed.meta === 'object' ? parsed.meta : {},
          blocks,
          isV2: true,
        };
      }
      if (Array.isArray(parsed) && parsed.length > 0) {
        return {
          meta: {},
          blocks: parsed.map(normalizeRawBlock),
          isV2: false,
        };
      }
    } catch {
      // Fallback directo a Markdown
    }
  }

  return {
    meta: {},
    blocks: parseMarkdownToBlocks(page.contentMarkdown),
    isV2: false,
  };
}

export function parseRawBlocksForPage(
  page: Pick<NotePageRecord, 'blocksJson' | 'contentMarkdown'>
): NoteBlock[] {
  return parseDocumentForPage(page).blocks;
}

export function loadBlocksForPage(
  page: Pick<NotePageRecord, 'blocksJson' | 'contentMarkdown'>
): NoteBlock[] {
  return sanitizeLegacyPlaceholderBlocks(parseRawBlocksForPage(page));
}

export function loadDocumentForPage(
  page: Pick<NotePageRecord, 'blocksJson' | 'contentMarkdown'>
): { meta: NotePageMeta; blocks: NoteBlock[] } {
  const doc = parseDocumentForPage(page);
  return {
    meta: doc.meta,
    blocks: sanitizeLegacyPlaceholderBlocks(doc.blocks),
  };
}

export function sanitizeLegacyNotePageRecord(
  page: Pick<NotePageRecord, 'title' | 'contentMarkdown' | 'blocksJson'>
): { title: string; contentMarkdown: string; blocksJson: string } | null {
  const hasLegacyTitle = isLegacyPlaceholderTitle(page.title);
  const nextTitle = hasLegacyTitle ? '' : page.title;

  const doc = parseDocumentForPage(page);
  const rawBlocks = doc.blocks;
  const cleanedBlocks = sanitizeLegacyPlaceholderBlocks(rawBlocks);

  const hasLegacyBlocks =
    rawBlocks.length !== cleanedBlocks.length ||
    rawBlocks.some(
      (b, idx) =>
        b.type !== cleanedBlocks[idx]?.type || b.text !== cleanedBlocks[idx]?.text
    );

  const hasLegacyMarkdown =
    page.contentMarkdown.trim().length > 0 &&
    page.contentMarkdown
      .replace(/\r\n/g, '\n')
      .split('\n')
      .some((line) => {
        const trimmed = line.trim();
        if (!trimmed) return false;
        if (isLegacyPlaceholderBody(trimmed)) return true;
        if (/^#+\s*/.test(trimmed) && isLegacyPlaceholderHeadingText(trimmed)) {
          return true;
        }
        return false;
      });

  if (!hasLegacyTitle && !hasLegacyBlocks && !hasLegacyMarkdown) {
    return null;
  }

  const nextBlocksJson = doc.isV2
    ? serializeDocumentV2Json(doc.meta, cleanedBlocks)
    : JSON.stringify(cleanedBlocks);

  return {
    title: nextTitle,
    blocksJson: nextBlocksJson,
    contentMarkdown: serializeBlocksToMarkdown(cleanedBlocks).trim(),
  };
}

/**
 * Detecta atajos Markdown en vivo mientras el usuario escribe dentro de un párrafo.
 */
export function detectLiveMarkdownShortcut(
  block: NoteBlock,
  nextText: string
): NoteBlock | null {
  if (block.type !== 'paragraph' || nextText.includes('\n')) return null;

  if (nextText.startsWith('### ')) {
    return { ...block, type: 'h3', text: nextText.slice(4) };
  }
  if (nextText.startsWith('## ')) {
    return { ...block, type: 'h2', text: nextText.slice(3) };
  }
  if (nextText.startsWith('# ')) {
    return { ...block, type: 'h1', text: nextText.slice(2) };
  }
  if (nextText.startsWith('- [ ] ') || nextText.startsWith('[] ')) {
    const rest = nextText.startsWith('- [ ] ')
      ? nextText.slice(6)
      : nextText.slice(3);
    return { ...block, type: 'checklist', checked: false, text: rest };
  }
  if (nextText.startsWith('- [x] ') || nextText.startsWith('[x] ')) {
    const rest = nextText.startsWith('- [x] ')
      ? nextText.slice(6)
      : nextText.slice(4);
    return { ...block, type: 'checklist', checked: true, text: rest };
  }
  if (nextText.startsWith('>> ')) {
    return createBlock('toggle', {
      id: block.id,
      text: nextText.slice(3),
      isOpen: true,
    });
  }
  if (nextText.startsWith('> ')) {
    return { ...block, type: 'callout', tone: 'idea', text: nextText.slice(2) };
  }
  if (nextText.startsWith('" ')) {
    return { ...block, type: 'quote', text: nextText.slice(2) };
  }
  if (nextText.startsWith('```')) {
    const lang = nextText.slice(3).trim() || 'ts';
    return { ...block, type: 'code', language: lang, text: '' };
  }
  if (nextText.trim() === '---') {
    return { ...block, type: 'divider', text: '' };
  }

  return null;
}

export function getHeadingRank(type: NoteBlockType): 1 | 2 | 3 | null {
  if (type === 'h1') return 1;
  if (type === 'h2') return 2;
  if (type === 'h3') return 3;
  return null;
}

/**
 * Devuelve el índice exclusivo donde termina la sección controlada por un título H1/H2/H3.
 * Un H1 agrupa todo hasta el siguiente H1; H2 hasta el siguiente H1/H2; H3 hasta el siguiente H1/H2/H3.
 */
export function getHeadingSectionEndIndex(
  blocks: NoteBlock[],
  headingIndex: number
): number {
  const rank = getHeadingRank(blocks[headingIndex]?.type ?? 'paragraph');
  if (!rank) return headingIndex + 1;
  let end = headingIndex + 1;
  while (end < blocks.length) {
    const nextRank = getHeadingRank(blocks[end]!.type);
    if (nextRank !== null && nextRank <= rank) {
      break;
    }
    end += 1;
  }
  return end;
}

export function computeChecklistProgress(blocks: NoteBlock[]): {
  done: number;
  total: number;
} {
  let done = 0;
  let total = 0;

  const walk = (list: NoteBlock[]) => {
    for (const b of list) {
      if (b.type === 'checklist') {
        total += 1;
        if (b.checked) done += 1;
      }
      if (b.children?.length) {
        walk(b.children);
      }
      if (b.columns?.length) {
        for (const col of b.columns) {
          walk(col);
        }
      }
    }
  };

  walk(blocks);
  return { done, total };
}
