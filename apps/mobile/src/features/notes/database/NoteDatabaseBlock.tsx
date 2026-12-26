import React, { useMemo, useState } from 'react';
import {
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import type { NotePageRecord } from '@organiza/shared/schema';
import {
  ArrowRight,
  ArrowUpRight,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Database,
  LayoutGrid,
  ListCheck,
  Plus,
  Search,
  Trash2,
  X,
} from '../../../components/icons';
import { createLocalId } from '../../../db/seedData';
import { radii } from '../../../theme/tokens';
import { useTheme } from '../../../theme/ThemeContext';
import { extractFirstVisualFromPage } from '../noteDocument';
import { NoteCoverSurface, NotePageIcon } from '../NotePageIcon';
import {
  createDatabaseRow,
  DATABASE_OPTION_PALETTE,
  DEFAULT_PRIORITY_OPTIONS,
  DEFAULT_STATUS_OPTIONS,
  type DatabaseCellValue,
  type DatabaseColumn,
  type DatabaseColumnType,
  type DatabaseOptionColor,
  type DatabaseRow,
  type DatabaseViewType,
  type NoteEmbeddedDatabase,
} from './noteDatabaseTypes';

export interface NoteDatabaseBlockProps {
  database: NoteEmbeddedDatabase;
  allPages: NotePageRecord[];
  isFocused: boolean;
  onFocus: () => void;
  onChangeDatabase: (next: NoteEmbeddedDatabase) => void;
  onOpenOrCreateRowPage: (
    row: DatabaseRow,
    onAttachPageId: (pageId: string) => void
  ) => void;
  onRemoveBlock: () => void;
}

const VIEW_TABS: readonly {
  id: DatabaseViewType;
  label: string;
}[] = [
  { id: 'table', label: 'Tabla' },
  { id: 'board', label: 'Tablero' },
  { id: 'gallery', label: 'Galería' },
  { id: 'calendar', label: 'Calendario' },
];

const ADD_COLUMN_TYPES: readonly {
  type: DatabaseColumnType;
  label: string;
}[] = [
  { type: 'text', label: 'Texto' },
  { type: 'status', label: 'Estado' },
  { type: 'select', label: 'Selección' },
  { type: 'date', label: 'Fecha' },
  { type: 'checkbox', label: 'Casilla' },
  { type: 'number', label: 'Número' },
  { type: 'url', label: 'Enlace' },
];

const WEEKDAYS_ES = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'] as const;
const MONTHS_ES = [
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

function buildMonthGrid(year: number, monthIndex: number) {
  const firstDay = new Date(year, monthIndex, 1);
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const startOffset = (firstDay.getDay() + 6) % 7;
  const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;
  const cells: Array<{ dateKey: string; day: number; inMonth: boolean }> = [];

  for (let i = 0; i < totalCells; i += 1) {
    const dt = new Date(year, monthIndex, 1 - startOffset + i);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    cells.push({
      dateKey: `${y}-${m}-${d}`,
      day: dt.getDate(),
      inMonth: dt.getMonth() === monthIndex,
    });
  }
  return cells;
}

export const NoteDatabaseBlock: React.FC<NoteDatabaseBlockProps> = ({
  database,
  allPages,
  isFocused,
  onFocus,
  onChangeDatabase,
  onOpenOrCreateRowPage,
  onRemoveBlock,
}) => {
  const { theme, isDark } = useTheme();
  const { width } = useWindowDimensions();
  const [searchQuery, setSearchQuery] = useState('');
  const [showAddCol, setShowAddCol] = useState(false);
  const [newColName, setNewColName] = useState('');
  const [calCursor, setCalCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  const subtleBorder = isDark
    ? 'rgba(255, 255, 255, 0.09)'
    : 'rgba(15, 17, 21, 0.09)';
  const surfaceBg = isDark ? '#14171E' : '#FFFFFF';
  const headerBg = isDark
    ? 'rgba(255, 255, 255, 0.035)'
    : 'rgba(15, 17, 21, 0.03)';

  const pageById = useMemo(
    () => new Map(allPages.map((p) => [p.id, p])),
    [allPages]
  );

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return database.rows;
    return database.rows.filter((row) => {
      if (row.title.toLowerCase().includes(q)) return true;
      return Object.values(row.values).some((v) =>
        typeof v === 'string'
          ? v.toLowerCase().includes(q)
          : Array.isArray(v)
            ? v.some((x) => x.toLowerCase().includes(q))
            : false
      );
    });
  }, [database.rows, searchQuery]);

  const groupColumn = useMemo(() => {
    if (database.groupByColumnId) {
      const found = database.columns.find((c) => c.id === database.groupByColumnId);
      if (found) return found;
    }
    return (
      database.columns.find((c) => c.type === 'status' || c.type === 'select') ??
      null
    );
  }, [database.columns, database.groupByColumnId]);

  const dateColumn = useMemo(() => {
    if (database.dateColumnId) {
      const found = database.columns.find((c) => c.id === database.dateColumnId);
      if (found) return found;
    }
    return database.columns.find((c) => c.type === 'date') ?? null;
  }, [database.columns, database.dateColumnId]);

  const updateRow = (rowId: string, patch: Partial<DatabaseRow>) => {
    onChangeDatabase({
      ...database,
      rows: database.rows.map((r) => (r.id === rowId ? { ...r, ...patch } : r)),
    });
  };

  const updateCell = (rowId: string, colId: string, value: DatabaseCellValue) => {
    onChangeDatabase({
      ...database,
      rows: database.rows.map((r) =>
        r.id === rowId
          ? { ...r, values: { ...r.values, [colId]: value } }
          : r
      ),
    });
  };

  const addRow = (initialValues?: Record<string, DatabaseCellValue>, title = '') => {
    onFocus();
    const created = createDatabaseRow(database, {
      title,
      values: initialValues,
    });
    onChangeDatabase({
      ...database,
      rows: [...database.rows, created],
    });
  };

  const removeRow = (rowId: string) => {
    onChangeDatabase({
      ...database,
      rows: database.rows.filter((r) => r.id !== rowId),
    });
  };

  const addColumn = (type: DatabaseColumnType) => {
    const labelMap: Record<DatabaseColumnType, string> = {
      text: 'Notas',
      status: 'Estado',
      select: 'Categoría',
      multi_select: 'Etiquetas',
      date: 'Fecha',
      checkbox: 'Listo',
      number: 'Valor',
      url: 'Enlace',
    };
    const col: DatabaseColumn = {
      id: createLocalId(),
      name: newColName.trim() || labelMap[type],
      type,
      options:
        type === 'status'
          ? [...DEFAULT_STATUS_OPTIONS]
          : type === 'select'
            ? [...DEFAULT_PRIORITY_OPTIONS]
            : undefined,
    };
    onChangeDatabase({
      ...database,
      columns: [...database.columns, col],
      groupByColumnId:
        !database.groupByColumnId && (type === 'status' || type === 'select')
          ? col.id
          : database.groupByColumnId,
      dateColumnId:
        !database.dateColumnId && type === 'date'
          ? col.id
          : database.dateColumnId,
    });
    setNewColName('');
    setShowAddCol(false);
  };

  const resolveOptionColor = (
    col: DatabaseColumn,
    label: string
  ): DatabaseOptionColor => {
    const opt = col.options?.find((o) => o.label === label);
    return opt?.color ?? 'gray';
  };

  const cycleSelectOption = (row: DatabaseRow, col: DatabaseColumn) => {
    const opts =
      col.options && col.options.length > 0
        ? col.options
        : col.type === 'status'
          ? DEFAULT_STATUS_OPTIONS
          : DEFAULT_PRIORITY_OPTIONS;
    const current = typeof row.values[col.id] === 'string' ? String(row.values[col.id]) : '';
    const idx = opts.findIndex((o) => o.label === current);
    const next = opts[(idx + 1) % opts.length]?.label ?? opts[0]?.label ?? '';
    updateCell(row.id, col.id, next);
  };

  const openRowPage = (row: DatabaseRow) => {
    onOpenOrCreateRowPage(row, (pageId) => {
      updateRow(row.id, { pageId });
    });
  };

  const renderBadge = (col: DatabaseColumn, value: DatabaseCellValue, onPress?: () => void) => {
    if (typeof value !== 'string' || !value) {
      return (
        <Pressable onPress={onPress} style={[styles.emptyChip, { borderColor: subtleBorder }]}>
          <Text style={[styles.emptyChipText, { color: theme.textMuted }]}>—</Text>
        </Pressable>
      );
    }
    const colorKey = resolveOptionColor(col, value);
    const pal = DATABASE_OPTION_PALETTE[colorKey];
    return (
      <Pressable
        onPress={onPress}
        style={[
          styles.selectPill,
          { backgroundColor: isDark ? pal.bgDark : pal.bgLight },
        ]}
      >
        <View style={[styles.selectDot, { backgroundColor: pal.dot }]} />
        <Text
          style={[
            styles.selectPillText,
            { color: isDark ? pal.textDark : pal.textLight },
          ]}
          numberOfLines={1}
        >
          {value}
        </Text>
      </Pressable>
    );
  };

  // --- VISTA TABLA ---
  const renderTableView = () => (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <View style={styles.tableWrap}>
        {/* Header */}
        <View style={[styles.tableRow, { backgroundColor: headerBg, borderBottomColor: subtleBorder }]}>
          <View style={[styles.titleColCell, { borderRightColor: subtleBorder }]}>
            <Text style={[styles.colHeaderText, { color: theme.textMuted }]}>
              Nombre
            </Text>
          </View>
          {database.columns.map((col) => (
            <View
              key={col.id}
              style={[styles.dataColCell, { borderRightColor: subtleBorder }]}
            >
              <Text
                style={[styles.colHeaderText, { color: theme.textMuted }]}
                numberOfLines={1}
              >
                {col.name}
              </Text>
            </View>
          ))}
          <View style={styles.rowActionCol} />
        </View>

        {/* Rows */}
        {filteredRows.map((row) => {
          const linkedPage = row.pageId ? pageById.get(row.pageId) : null;
          return (
            <View
              key={row.id}
              style={[styles.tableRow, { borderBottomColor: subtleBorder }]}
            >
              <View style={[styles.titleColCell, { borderRightColor: subtleBorder }]}>
                <View style={styles.rowTitleInner}>
                  <NotePageIcon
                    page={linkedPage}
                    iconStyle={
                      linkedPage
                        ? undefined
                        : { kind: 'vector', value: row.icon || 'FileText' }
                    }
                    size={14}
                    defaultColor={theme.textSecondary}
                  />
                  <TextInput
                    value={row.title}
                    onFocus={onFocus}
                    onChangeText={(txt) => updateRow(row.id, { title: txt })}
                    placeholder="Sin título..."
                    placeholderTextColor={theme.textMuted}
                    style={[styles.rowTitleInput, { color: theme.textPrimary }]}
                  />
                  <Pressable
                    onPress={() => openRowPage(row)}
                    hitSlop={4}
                    style={[
                      styles.openPagePill,
                      { backgroundColor: theme.pillBg, borderColor: subtleBorder },
                    ]}
                  >
                    <Text style={[styles.openPageText, { color: theme.textSecondary }]}>
                      Abrir
                    </Text>
                  </Pressable>
                </View>
              </View>

              {database.columns.map((col) => {
                const val = row.values[col.id] ?? null;
                return (
                  <View
                    key={col.id}
                    style={[styles.dataColCell, { borderRightColor: subtleBorder }]}
                  >
                    {col.type === 'status' || col.type === 'select' ? (
                      renderBadge(col, val, () => cycleSelectOption(row, col))
                    ) : col.type === 'checkbox' ? (
                      <Pressable
                        onPress={() => updateCell(row.id, col.id, !val)}
                        style={[
                          styles.checkboxBtn,
                          {
                            backgroundColor: val
                              ? theme.accentPrimary
                              : 'transparent',
                            borderColor: val
                              ? theme.accentPrimary
                              : theme.textMuted,
                          },
                        ]}
                      >
                        {val ? (
                          <Check size={11} color="#FFFFFF" strokeWidth={2.6} />
                        ) : null}
                      </Pressable>
                    ) : col.type === 'url' ? (
                      <View style={styles.urlCellRow}>
                        <TextInput
                          value={typeof val === 'string' ? val : ''}
                          onFocus={onFocus}
                          onChangeText={(txt) => updateCell(row.id, col.id, txt)}
                          placeholder="https://..."
                          placeholderTextColor={theme.textMuted}
                          style={[styles.cellTextInput, { color: theme.accentPrimaryLink }]}
                        />
                        {typeof val === 'string' && val.startsWith('http') ? (
                          <Pressable onPress={() => void Linking.openURL(val)} hitSlop={6}>
                            <ArrowUpRight size={12} color={theme.accentPrimaryLink} strokeWidth={2} />
                          </Pressable>
                        ) : null}
                      </View>
                    ) : (
                      <TextInput
                        value={val !== null && val !== undefined ? String(val) : ''}
                        onFocus={onFocus}
                        onChangeText={(txt) =>
                          updateCell(
                            row.id,
                            col.id,
                            col.type === 'number'
                              ? txt.trim() === ''
                                ? null
                                : Number(txt) || txt
                              : txt
                          )
                        }
                        placeholder={col.type === 'date' ? 'YYYY-MM-DD' : '—'}
                        placeholderTextColor={theme.textMuted}
                        style={[styles.cellTextInput, { color: theme.textPrimary }]}
                      />
                    )}
                  </View>
                );
              })}

              <View style={styles.rowActionCol}>
                <Pressable onPress={() => removeRow(row.id)} hitSlop={6}>
                  <Trash2 size={12} color={theme.textMuted} />
                </Pressable>
              </View>
            </View>
          );
        })}

        <Pressable
          onPress={() => addRow()}
          style={[styles.addRowFooter, { backgroundColor: 'transparent' }]}
        >
          <Plus size={13} color={theme.textMuted} strokeWidth={2} />
          <Text style={[styles.addRowText, { color: theme.textMuted }]}>
            Nueva fila
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );

  // --- VISTA TABLERO (KANBAN) ---
  const renderBoardView = () => {
    const col = groupColumn;
    const lanes = col?.options?.length
      ? col.options
      : DEFAULT_STATUS_OPTIONS;

    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.boardRow}
      >
        {lanes.map((lane) => {
          const pal = DATABASE_OPTION_PALETTE[lane.color];
          const laneRows = filteredRows.filter((row) => {
            if (!col) return true;
            const raw = row.values[col.id];
            if (typeof raw === 'string' && raw) return raw === lane.label;
            return lane.label === lanes[0]?.label;
          });

          return (
            <View
              key={lane.label}
              style={[
                styles.boardCol,
                { backgroundColor: headerBg, borderColor: subtleBorder },
              ]}
            >
              <View style={styles.boardColHeader}>
                <View
                  style={[
                    styles.selectPill,
                    { backgroundColor: isDark ? pal.bgDark : pal.bgLight },
                  ]}
                >
                  <View style={[styles.selectDot, { backgroundColor: pal.dot }]} />
                  <Text
                    style={[
                      styles.selectPillText,
                      { color: isDark ? pal.textDark : pal.textLight },
                    ]}
                  >
                    {lane.label}
                  </Text>
                </View>
                <Text style={[styles.laneCount, { color: theme.textMuted }]}>
                  {laneRows.length}
                </Text>
              </View>

              <View style={styles.boardCardsStack}>
                {laneRows.map((row) => {
                  const linkedPage = row.pageId ? pageById.get(row.pageId) : null;
                  const dateVal = dateColumn ? row.values[dateColumn.id] : null;
                  return (
                    <Pressable
                      key={row.id}
                      onPress={() => openRowPage(row)}
                      style={[
                        styles.boardCard,
                        { backgroundColor: surfaceBg, borderColor: subtleBorder },
                      ]}
                    >
                      <View style={styles.boardCardTop}>
                        <NotePageIcon
                          page={linkedPage}
                          iconStyle={
                            linkedPage
                              ? undefined
                              : { kind: 'vector', value: row.icon || 'FileText' }
                          }
                          size={14}
                          defaultColor={theme.textSecondary}
                        />
                        <Text
                          style={[styles.boardCardTitle, { color: theme.textPrimary }]}
                          numberOfLines={2}
                        >
                          {row.title || 'Sin título'}
                        </Text>
                      </View>

                      <View style={styles.boardCardFooter}>
                        {typeof dateVal === 'string' && dateVal ? (
                          <Text style={[styles.boardCardMeta, { color: theme.textMuted }]}>
                            {dateVal}
                          </Text>
                        ) : (
                          <View />
                        )}

                        {col ? (
                          <Pressable
                            onPress={(e) => {
                              e.stopPropagation();
                              cycleSelectOption(row, col);
                            }}
                            style={[
                              styles.moveNextPill,
                              { backgroundColor: theme.pillBg },
                            ]}
                          >
                            <ArrowRight size={11} color={theme.textSecondary} strokeWidth={2} />
                          </Pressable>
                        ) : null}
                      </View>
                    </Pressable>
                  );
                })}
              </View>

              <Pressable
                onPress={() =>
                  addRow(col ? { [col.id]: lane.label } : undefined, '')
                }
                style={styles.boardAddBtn}
              >
                <Plus size={12} color={theme.textMuted} strokeWidth={2} />
                <Text style={[styles.boardAddText, { color: theme.textMuted }]}>
                  Nuevo
                </Text>
              </Pressable>
            </View>
          );
        })}
      </ScrollView>
    );
  };

  // --- VISTA GALERÍA ---
  const renderGalleryView = () => {
    const cardWidth = width >= 920 ? '31.6%' : width >= 560 ? '48%' : '100%';
    return (
      <View style={styles.galleryGrid}>
        {filteredRows.map((row) => {
          const linkedPage = row.pageId ? pageById.get(row.pageId) : null;
          const visual = linkedPage ? extractFirstVisualFromPage(linkedPage) : null;
          return (
            <Pressable
              key={row.id}
              onPress={() => openRowPage(row)}
              style={[
                styles.galleryCard,
                {
                  width: cardWidth,
                  backgroundColor: surfaceBg,
                  borderColor: subtleBorder,
                },
              ]}
            >
              <NoteCoverSurface
                cover={visual?.kind === 'cover' ? visual.cover : null}
                fallbackImageUrl={
                  row.coverUrl || (visual?.kind === 'image' ? visual.url : null)
                }
                style={styles.galleryBanner}
              />
              <View style={styles.galleryBody}>
                <View style={styles.galleryTitleRow}>
                  <NotePageIcon
                    page={linkedPage}
                    iconStyle={
                      linkedPage
                        ? undefined
                        : { kind: 'vector', value: row.icon || 'FileText' }
                    }
                    size={15}
                    defaultColor={theme.textPrimary}
                  />
                  <Text
                    style={[styles.galleryTitle, { color: theme.textPrimary }]}
                    numberOfLines={1}
                  >
                    {row.title || 'Sin título'}
                  </Text>
                </View>

                <View style={styles.galleryPropsWrap}>
                  {database.columns.slice(0, 3).map((col) => {
                    const val = row.values[col.id];
                    if (val === null || val === undefined || val === '') return null;
                    if (col.type === 'status' || col.type === 'select') {
                      return (
                        <View key={col.id}>
                          {renderBadge(col, val, () => cycleSelectOption(row, col))}
                        </View>
                      );
                    }
                    return (
                      <Text
                        key={col.id}
                        style={[styles.galleryPropMeta, { color: theme.textMuted }]}
                        numberOfLines={1}
                      >
                        {col.name}: {typeof val === 'boolean' ? (val ? 'Sí' : 'No') : String(val)}
                      </Text>
                    );
                  })}
                </View>
              </View>
            </Pressable>
          );
        })}

        <Pressable
          onPress={() => addRow()}
          style={[
            styles.galleryAddCard,
            { width: cardWidth, borderColor: subtleBorder },
          ]}
        >
          <Plus size={16} color={theme.textMuted} strokeWidth={2} />
          <Text style={[styles.boardAddText, { color: theme.textMuted }]}>
            Nueva tarjeta
          </Text>
        </Pressable>
      </View>
    );
  };

  // --- VISTA CALENDARIO ---
  const renderCalendarView = () => {
    const cells = buildMonthGrid(calCursor.year, calCursor.month);
    const rowsByDate = new Map<string, DatabaseRow[]>();
    if (dateColumn) {
      for (const row of filteredRows) {
        const dk = row.values[dateColumn.id];
        if (typeof dk === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dk)) {
          const list = rowsByDate.get(dk);
          if (list) list.push(row);
          else rowsByDate.set(dk, [row]);
        }
      }
    }

    const stepMonth = (delta: number) => {
      setCalCursor((prev) => {
        const dt = new Date(prev.year, prev.month + delta, 1);
        return { year: dt.getFullYear(), month: dt.getMonth() };
      });
    };

    return (
      <View style={styles.calWrap}>
        <View style={styles.calHeader}>
          <Text style={[styles.calMonthLabel, { color: theme.textPrimary }]}>
            {MONTHS_ES[calCursor.month]} {calCursor.year}
          </Text>
          <View style={styles.calNavBtns}>
            <Pressable
              onPress={() => stepMonth(-1)}
              style={[styles.calNavBtn, { backgroundColor: theme.pillBg }]}
            >
              <ChevronLeft size={14} color={theme.textSecondary} strokeWidth={2} />
            </Pressable>
            <Pressable
              onPress={() => stepMonth(1)}
              style={[styles.calNavBtn, { backgroundColor: theme.pillBg }]}
            >
              <ChevronRight size={14} color={theme.textSecondary} strokeWidth={2} />
            </Pressable>
          </View>
        </View>

        <View style={styles.calWeekdaysRow}>
          {WEEKDAYS_ES.map((wd) => (
            <Text key={wd} style={[styles.calWeekday, { color: theme.textMuted }]}>
              {wd}
            </Text>
          ))}
        </View>

        <View style={[styles.calGrid, { borderColor: subtleBorder }]}>
          {cells.map((cell) => {
            const dayRows = rowsByDate.get(cell.dateKey) ?? [];
            return (
              <Pressable
                key={cell.dateKey}
                onPress={() =>
                  dateColumn && addRow({ [dateColumn.id]: cell.dateKey }, '')
                }
                style={[
                  styles.calCell,
                  {
                    borderColor: subtleBorder,
                    opacity: cell.inMonth ? 1 : 0.45,
                  },
                ]}
              >
                <Text style={[styles.calDayNum, { color: theme.textSecondary }]}>
                  {cell.day}
                </Text>
                {dayRows.slice(0, 2).map((row) => (
                  <Pressable
                    key={row.id}
                    onPress={(e) => {
                      e.stopPropagation();
                      openRowPage(row);
                    }}
                    style={[
                      styles.calEventPill,
                      { backgroundColor: theme.accentPrimarySoft },
                    ]}
                  >
                    <Text
                      style={[
                        styles.calEventText,
                        { color: theme.accentPrimaryLink },
                      ]}
                      numberOfLines={1}
                    >
                      {row.title || 'Sin título'}
                    </Text>
                  </Pressable>
                ))}
                {dayRows.length > 2 ? (
                  <Text style={[styles.calMoreText, { color: theme.textMuted }]}>
                    +{dayRows.length - 2} más
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  };

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: surfaceBg,
          borderColor: isFocused ? theme.accentPrimaryBorder : subtleBorder,
        },
      ]}
    >
      {/* Cabecera de la Base de Datos */}
      <View style={[styles.dbHeader, { borderBottomColor: subtleBorder }]}>
        <View style={styles.dbTitleRow}>
          <Database size={15} color="#EA580C" />
          <TextInput
            value={database.title}
            onFocus={onFocus}
            onChangeText={(txt) => onChangeDatabase({ ...database, title: txt })}
            placeholder="Título de la base de datos"
            placeholderTextColor={theme.textMuted}
            style={[styles.dbTitleInput, { color: theme.textPrimary }]}
          />
          <Pressable
            onPress={() => addRow()}
            style={[styles.newRowBtn, { backgroundColor: theme.accentPrimary }]}
          >
            <Plus size={12} color="#FFFFFF" strokeWidth={2.3} />
            <Text style={styles.newRowBtnText}>Nuevo</Text>
          </Pressable>
          <Pressable
            onPress={onRemoveBlock}
            hitSlop={6}
            style={[styles.iconSmallBtn, { backgroundColor: theme.dangerSoft }]}
          >
            <Trash2 size={12} color={theme.danger} />
          </Pressable>
        </View>

        {/* Barra de Vistas + Filtro + Añadir columna */}
        <View style={styles.dbSubToolbar}>
          <View style={styles.viewTabsRow}>
            {VIEW_TABS.map((v) => {
              const active = database.activeView === v.id;
              return (
                <Pressable
                  key={v.id}
                  onPress={() => {
                    onFocus();
                    onChangeDatabase({ ...database, activeView: v.id });
                  }}
                  style={[
                    styles.viewTabBtn,
                    {
                      backgroundColor: active
                        ? theme.accentPrimarySoft
                        : 'transparent',
                    },
                  ]}
                >
                  {v.id === 'table' ? (
                    <ListCheck
                      size={12}
                      color={active ? theme.accentPrimaryLink : theme.textMuted}
                    />
                  ) : v.id === 'board' || v.id === 'gallery' ? (
                    <LayoutGrid
                      size={12}
                      color={active ? theme.accentPrimaryLink : theme.textMuted}
                    />
                  ) : (
                    <Calendar
                      size={12}
                      color={active ? theme.accentPrimaryLink : theme.textMuted}
                    />
                  )}
                  <Text
                    style={[
                      styles.viewTabText,
                      {
                        color: active
                          ? theme.accentPrimaryLink
                          : theme.textSecondary,
                      },
                    ]}
                  >
                    {v.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.toolbarRight}>
            <View
              style={[
                styles.miniSearch,
                { backgroundColor: theme.inputBg, borderColor: subtleBorder },
              ]}
            >
              <Search size={11} color={theme.textMuted} strokeWidth={2} />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Filtrar..."
                placeholderTextColor={theme.textMuted}
                style={[styles.miniSearchInput, { color: theme.textPrimary }]}
              />
              {searchQuery ? (
                <Pressable onPress={() => setSearchQuery('')}>
                  <X size={11} color={theme.textMuted} strokeWidth={2} />
                </Pressable>
              ) : null}
            </View>

            <Pressable
              onPress={() => setShowAddCol((prev) => !prev)}
              style={[
                styles.addColToggleBtn,
                { backgroundColor: theme.pillBg, borderColor: subtleBorder },
              ]}
            >
              <Plus size={11} color={theme.textSecondary} strokeWidth={2.2} />
              <Text style={[styles.addColToggleText, { color: theme.textSecondary }]}>
                Columna
              </Text>
            </Pressable>
          </View>
        </View>

        {showAddCol ? (
          <View style={[styles.addColPanel, { backgroundColor: headerBg, borderColor: subtleBorder }]}>
            <TextInput
              value={newColName}
              onChangeText={setNewColName}
              placeholder="Nombre de la nueva columna (opcional)..."
              placeholderTextColor={theme.textMuted}
              style={[
                styles.newColInput,
                {
                  backgroundColor: surfaceBg,
                  borderColor: subtleBorder,
                  color: theme.textPrimary,
                },
              ]}
            />
            <View style={styles.addColTypePills}>
              {ADD_COLUMN_TYPES.map((ct) => (
                <Pressable
                  key={ct.type}
                  onPress={() => addColumn(ct.type)}
                  style={[
                    styles.addColTypePill,
                    { backgroundColor: surfaceBg, borderColor: subtleBorder },
                  ]}
                >
                  <Text style={[styles.addColTypeText, { color: theme.textPrimary }]}>
                    + {ct.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
      </View>

      {/* Cuerpo según vista activa */}
      <View style={styles.viewBody}>
        {database.activeView === 'table'
          ? renderTableView()
          : database.activeView === 'board'
            ? renderBoardView()
            : database.activeView === 'gallery'
              ? renderGalleryView()
              : renderCalendarView()}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  dbHeader: {
    padding: 12,
    borderBottomWidth: 1,
    gap: 10,
  },
  dbTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dbTitleInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 15,
    fontWeight: '700',
    paddingVertical: 1,
  },
  newRowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  newRowBtnText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '600',
  },
  iconSmallBtn: {
    width: 26,
    height: 26,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dbSubToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  viewTabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 4,
  },
  viewTabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
  },
  viewTabText: {
    fontSize: 12,
    fontWeight: '600',
  },
  toolbarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  miniSearch: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    width: 128,
  },
  miniSearchInput: {
    flex: 1,
    fontSize: 11.5,
    minWidth: 0,
    paddingVertical: 0,
  },
  addColToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  addColToggleText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  addColPanel: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 9,
    gap: 8,
  },
  newColInput: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 6,
    fontSize: 12.5,
  },
  addColTypePills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  addColTypePill: {
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  addColTypeText: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  viewBody: {
    paddingBottom: 6,
  },
  tableWrap: {
    minWidth: '100%',
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    minHeight: 38,
  },
  titleColCell: {
    width: 230,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRightWidth: 1,
  },
  dataColCell: {
    width: 132,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRightWidth: 1,
    justifyContent: 'center',
  },
  rowActionCol: {
    width: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colHeaderText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  rowTitleInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rowTitleInput: {
    flex: 1,
    minWidth: 0,
    fontSize: Platform.OS === 'web' ? 13 : 12.5,
    fontWeight: '600',
    paddingVertical: 1,
  },
  openPagePill: {
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    borderRadius: 5,
    borderWidth: 1,
  },
  openPageText: {
    fontSize: 10,
    fontWeight: '600',
  },
  selectPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    maxWidth: '100%',
  },
  selectDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  selectPillText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  emptyChip: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  emptyChipText: {
    fontSize: 11,
  },
  checkboxBtn: {
    width: 18,
    height: 18,
    borderRadius: 5,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  urlCellRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  cellTextInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    paddingVertical: 1,
  },
  addRowFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  addRowText: {
    fontSize: 12,
    fontWeight: '500',
  },
  boardRow: {
    padding: 12,
    gap: 10,
  },
  boardCol: {
    width: 224,
    borderRadius: 12,
    borderWidth: 1,
    padding: 9,
    gap: 8,
  },
  boardColHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  laneCount: {
    fontSize: 11,
    fontWeight: '600',
  },
  boardCardsStack: {
    gap: 7,
  },
  boardCard: {
    borderRadius: 9,
    borderWidth: 1,
    padding: 9,
    gap: 8,
  },
  boardCardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  boardCardTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 17,
  },
  boardCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  boardCardMeta: {
    fontSize: 10.5,
  },
  moveNextPill: {
    width: 22,
    height: 22,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boardAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 5,
    paddingHorizontal: 4,
  },
  boardAddText: {
    fontSize: 12,
    fontWeight: '500',
  },
  galleryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: 12,
    gap: 10,
  },
  galleryCard: {
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
  },
  galleryBanner: {
    height: 76,
    width: '100%',
  },
  galleryBody: {
    padding: 10,
    gap: 6,
  },
  galleryTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  galleryTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  galleryPropsWrap: {
    gap: 4,
  },
  galleryPropMeta: {
    fontSize: 11,
  },
  galleryAddCard: {
    minHeight: 120,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  calWrap: {
    padding: 12,
    gap: 8,
  },
  calHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  calMonthLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  calNavBtns: {
    flexDirection: 'row',
    gap: 6,
  },
  calNavBtn: {
    width: 26,
    height: 26,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calWeekdaysRow: {
    flexDirection: 'row',
  },
  calWeekday: {
    width: '14.28%',
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '600',
  },
  calGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderTopWidth: 1,
    borderLeftWidth: 1,
  },
  calCell: {
    width: '14.28%',
    minHeight: 68,
    padding: 4,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    gap: 3,
  },
  calDayNum: {
    fontSize: 11,
    fontWeight: '600',
  },
  calEventPill: {
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 4,
  },
  calEventText: {
    fontSize: 10,
    fontWeight: '600',
  },
  calMoreText: {
    fontSize: 9.5,
  },
});

export default NoteDatabaseBlock;
