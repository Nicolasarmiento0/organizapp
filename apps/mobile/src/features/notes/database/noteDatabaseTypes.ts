import { createLocalId } from '../../../db/seedData';

export type DatabaseColumnType =
  | 'text'
  | 'select'
  | 'multi_select'
  | 'status'
  | 'date'
  | 'checkbox'
  | 'number'
  | 'url';

export type DatabaseViewType = 'table' | 'board' | 'gallery' | 'calendar';

export type DatabaseOptionColor =
  | 'gray'
  | 'coral'
  | 'orange'
  | 'amber'
  | 'emerald'
  | 'blue'
  | 'purple'
  | 'pink';

export interface DatabaseSelectOption {
  label: string;
  color: DatabaseOptionColor;
}

export interface DatabaseColumn {
  id: string;
  name: string;
  type: DatabaseColumnType;
  options?: DatabaseSelectOption[];
}

export type DatabaseCellValue = string | string[] | number | boolean | null;

export interface DatabaseRow {
  id: string;
  title: string;
  icon?: string;
  coverUrl?: string | null;
  pageId?: string | null;
  values: Record<string, DatabaseCellValue>;
  createdAt: number;
}

export interface NoteEmbeddedDatabase {
  id: string;
  title: string;
  activeView: DatabaseViewType;
  columns: DatabaseColumn[];
  rows: DatabaseRow[];
  groupByColumnId?: string;
  dateColumnId?: string;
}

export const DATABASE_OPTION_PALETTE: Record<
  DatabaseOptionColor,
  { bgLight: string; bgDark: string; textLight: string; textDark: string; dot: string }
> = {
  gray: {
    bgLight: 'rgba(100, 116, 139, 0.12)',
    bgDark: 'rgba(148, 163, 184, 0.16)',
    textLight: '#475569',
    textDark: '#CBD5E1',
    dot: '#64748B',
  },
  coral: {
    bgLight: 'rgba(250, 107, 107, 0.14)',
    bgDark: 'rgba(250, 107, 107, 0.22)',
    textLight: '#D94343',
    textDark: '#FCA5A5',
    dot: '#FA6B6B',
  },
  orange: {
    bgLight: 'rgba(234, 88, 12, 0.13)',
    bgDark: 'rgba(249, 115, 22, 0.22)',
    textLight: '#C2410C',
    textDark: '#FDBA74',
    dot: '#EA580C',
  },
  amber: {
    bgLight: 'rgba(217, 119, 6, 0.14)',
    bgDark: 'rgba(245, 158, 11, 0.22)',
    textLight: '#B45309',
    textDark: '#FCD34D',
    dot: '#D97706',
  },
  emerald: {
    bgLight: 'rgba(16, 185, 129, 0.13)',
    bgDark: 'rgba(16, 185, 129, 0.22)',
    textLight: '#047857',
    textDark: '#6EE7B7',
    dot: '#10B981',
  },
  blue: {
    bgLight: 'rgba(37, 99, 235, 0.12)',
    bgDark: 'rgba(59, 130, 246, 0.22)',
    textLight: '#1D4ED8',
    textDark: '#93C5FD',
    dot: '#2563EB',
  },
  purple: {
    bgLight: 'rgba(147, 51, 234, 0.12)',
    bgDark: 'rgba(168, 85, 247, 0.22)',
    textLight: '#7E22CE',
    textDark: '#D8B4FE',
    dot: '#9333EA',
  },
  pink: {
    bgLight: 'rgba(219, 39, 119, 0.12)',
    bgDark: 'rgba(236, 72, 153, 0.22)',
    textLight: '#BE185D',
    textDark: '#F9A8D4',
    dot: '#DB2777',
  },
};

export const DEFAULT_STATUS_OPTIONS: DatabaseSelectOption[] = [
  { label: 'Por hacer', color: 'gray' },
  { label: 'En curso', color: 'blue' },
  { label: 'Listo', color: 'emerald' },
];

export const DEFAULT_PRIORITY_OPTIONS: DatabaseSelectOption[] = [
  { label: 'Alta', color: 'coral' },
  { label: 'Media', color: 'amber' },
  { label: 'Baja', color: 'gray' },
];

export type DatabasePresetKind = 'generic' | 'academic' | 'projects';

function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createDatabaseRow(
  database: Pick<NoteEmbeddedDatabase, 'columns'>,
  partial: Partial<DatabaseRow> = {}
): DatabaseRow {
  const values: Record<string, DatabaseCellValue> = {};
  for (const col of database.columns) {
    if (partial.values && partial.values[col.id] !== undefined) {
      values[col.id] = partial.values[col.id] ?? null;
    } else if (col.type === 'status') {
      values[col.id] = col.options?.[0]?.label ?? 'Por hacer';
    } else if (col.type === 'checkbox') {
      values[col.id] = false;
    } else if (col.type === 'multi_select') {
      values[col.id] = [];
    } else {
      values[col.id] = null;
    }
  }

  return {
    id: partial.id ?? createLocalId(),
    title: partial.title ?? '',
    icon: partial.icon,
    coverUrl: partial.coverUrl ?? null,
    pageId: partial.pageId ?? null,
    values,
    createdAt: partial.createdAt ?? Date.now(),
  };
}

export function createDefaultDatabase(
  preset: DatabasePresetKind = 'generic',
  initialView: DatabaseViewType = 'table'
): NoteEmbeddedDatabase {
  const today = todayIsoDate();

  if (preset === 'academic') {
    const statusColId = createLocalId();
    const courseColId = createLocalId();
    const dateColId = createLocalId();
    const weightColId = createLocalId();
    const columns: DatabaseColumn[] = [
      {
        id: courseColId,
        name: 'Ramo',
        type: 'select',
        options: [
          { label: 'Cátedra', color: 'orange' },
          { label: 'Laboratorio', color: 'blue' },
          { label: 'Taller', color: 'purple' },
        ],
      },
      {
        id: statusColId,
        name: 'Estado',
        type: 'status',
        options: [...DEFAULT_STATUS_OPTIONS],
      },
      { id: dateColId, name: 'Fecha', type: 'date' },
      { id: weightColId, name: 'Nota / %', type: 'text' },
    ];
    return {
      id: createLocalId(),
      title: 'Calendario Académico',
      activeView: initialView,
      columns,
      groupByColumnId: statusColId,
      dateColumnId: dateColId,
      rows: [
        createDatabaseRow(
          { columns },
          {
            title: 'Cátedra 1',
            icon: 'Calendar',
            values: {
              [courseColId]: 'Cátedra',
              [statusColId]: 'En curso',
              [dateColId]: today,
              [weightColId]: '25%',
            },
          }
        ),
        createDatabaseRow(
          { columns },
          {
            title: 'Ejercicio 1',
            icon: 'FileText',
            values: {
              [courseColId]: 'Taller',
              [statusColId]: 'Por hacer',
              [dateColId]: today,
              [weightColId]: '15%',
            },
          }
        ),
      ],
    };
  }

  if (preset === 'projects') {
    const statusColId = createLocalId();
    const priorityColId = createLocalId();
    const dateColId = createLocalId();
    const doneColId = createLocalId();
    const columns: DatabaseColumn[] = [
      {
        id: statusColId,
        name: 'Estado',
        type: 'status',
        options: [...DEFAULT_STATUS_OPTIONS],
      },
      {
        id: priorityColId,
        name: 'Prioridad',
        type: 'select',
        options: [...DEFAULT_PRIORITY_OPTIONS],
      },
      { id: dateColId, name: 'Entrega', type: 'date' },
      { id: doneColId, name: 'Revisado', type: 'checkbox' },
    ];
    return {
      id: createLocalId(),
      title: 'Base de Proyectos',
      activeView: initialView,
      columns,
      groupByColumnId: statusColId,
      dateColumnId: dateColId,
      rows: [
        createDatabaseRow(
          { columns },
          {
            title: 'Definir arquitectura y objetivos',
            icon: 'Rocket',
            values: {
              [statusColId]: 'En curso',
              [priorityColId]: 'Alta',
              [dateColId]: today,
              [doneColId]: false,
            },
          }
        ),
      ],
    };
  }

  const statusColId = createLocalId();
  const tagColId = createLocalId();
  const dateColId = createLocalId();
  const columns: DatabaseColumn[] = [
    {
      id: statusColId,
      name: 'Estado',
      type: 'status',
      options: [...DEFAULT_STATUS_OPTIONS],
    },
    {
      id: tagColId,
      name: 'Categoría',
      type: 'select',
      options: [
        { label: 'Personal', color: 'coral' },
        { label: 'Estudio', color: 'orange' },
        { label: 'Trabajo', color: 'blue' },
      ],
    },
    { id: dateColId, name: 'Fecha', type: 'date' },
  ];

  return {
    id: createLocalId(),
    title: 'Base de datos',
    activeView: initialView,
    columns,
    groupByColumnId: statusColId,
    dateColumnId: dateColId,
    rows: [
      createDatabaseRow(
        { columns },
        {
          title: 'Elemento 1',
          values: {
            [statusColId]: 'Por hacer',
            [tagColId]: 'Personal',
            [dateColId]: today,
          },
        }
      ),
    ],
  };
}

export function extractDatabasePlainText(db?: NoteEmbeddedDatabase | null): string {
  if (!db) return '';
  const parts: string[] = [db.title];
  for (const row of db.rows ?? []) {
    if (row.title) parts.push(row.title);
    for (const val of Object.values(row.values ?? {})) {
      if (typeof val === 'string' && val.trim()) parts.push(val);
      else if (Array.isArray(val)) parts.push(val.join(' '));
      else if (typeof val === 'number') parts.push(String(val));
    }
  }
  return parts.filter(Boolean).join(' ');
}
