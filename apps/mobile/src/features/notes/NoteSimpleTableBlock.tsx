import React from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Minus, Plus, Trash2 } from '../../components/icons';
import { radii } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';

export interface NoteSimpleTableBlockProps {
  rows: string[][];
  hasHeader: boolean;
  isFocused: boolean;
  onFocus: () => void;
  onChangeTable: (nextRows: string[][], nextHeader: boolean) => void;
  onRemoveBlock: () => void;
}

export const NoteSimpleTableBlock: React.FC<NoteSimpleTableBlockProps> = ({
  rows,
  hasHeader,
  isFocused,
  onFocus,
  onChangeTable,
  onRemoveBlock,
}) => {
  const { theme, isDark } = useTheme();
  const safeRows =
    rows.length > 0
      ? rows
      : [
          ['Columna 1', 'Columna 2'],
          ['', ''],
        ];
  const colCount = Math.max(1, safeRows[0]?.length ?? 2);

  const subtleBorder = isDark
    ? 'rgba(255, 255, 255, 0.09)'
    : 'rgba(15, 17, 21, 0.09)';
  const headerBg = isDark
    ? 'rgba(255, 255, 255, 0.06)'
    : 'rgba(15, 17, 21, 0.045)';

  const updateCell = (rIdx: number, cIdx: number, val: string) => {
    const next = safeRows.map((row, ri) =>
      ri === rIdx ? row.map((cell, ci) => (ci === cIdx ? val : cell)) : row
    );
    onChangeTable(next, hasHeader);
  };

  const addRow = () => {
    onFocus();
    onChangeTable([...safeRows, Array.from({ length: colCount }, () => '')], hasHeader);
  };

  const removeLastRow = () => {
    if (safeRows.length <= 1) return;
    onChangeTable(safeRows.slice(0, -1), hasHeader);
  };

  const addColumn = () => {
    onFocus();
    const next = safeRows.map((row, rIdx) => [
      ...row,
      rIdx === 0 && hasHeader ? `Columna ${colCount + 1}` : '',
    ]);
    onChangeTable(next, hasHeader);
  };

  const removeLastColumn = () => {
    if (colCount <= 1) return;
    const next = safeRows.map((row) => row.slice(0, -1));
    onChangeTable(next, hasHeader);
  };

  return (
    <View
      style={[
        styles.wrapper,
        {
          borderColor: isFocused ? theme.accentPrimaryBorder : subtleBorder,
          backgroundColor: theme.card,
        },
      ]}
    >
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.tableInner}>
          {safeRows.map((row, rIdx) => {
            const isHeaderRow = hasHeader && rIdx === 0;
            return (
              <View
                key={`row_${rIdx}`}
                style={[
                  styles.tr,
                  rIdx > 0 && { borderTopWidth: 1, borderTopColor: subtleBorder },
                  isHeaderRow && { backgroundColor: headerBg },
                ]}
              >
                {row.map((cell, cIdx) => (
                  <View
                    key={`cell_${rIdx}_${cIdx}`}
                    style={[
                      styles.td,
                      cIdx > 0 && {
                        borderLeftWidth: 1,
                        borderLeftColor: subtleBorder,
                      },
                    ]}
                  >
                    <TextInput
                      value={cell}
                      onFocus={onFocus}
                      onChangeText={(txt) => updateCell(rIdx, cIdx, txt)}
                      placeholder={isHeaderRow ? 'Encabezado' : '—'}
                      placeholderTextColor={theme.textMuted}
                      multiline
                      style={[
                        styles.cellInput,
                        {
                          color: theme.textPrimary,
                          fontWeight: isHeaderRow ? '700' : '400',
                        },
                      ]}
                    />
                  </View>
                ))}
              </View>
            );
          })}
        </View>
      </ScrollView>

      <View style={[styles.footerBar, { borderTopColor: subtleBorder }]}>
        <View style={styles.footerLeft}>
          <Pressable
            onPress={addRow}
            style={[styles.ctrlPill, { backgroundColor: theme.pillBg }]}
          >
            <Plus size={11} color={theme.textSecondary} strokeWidth={2.2} />
            <Text style={[styles.ctrlText, { color: theme.textSecondary }]}>
              Fila
            </Text>
          </Pressable>

          <Pressable
            onPress={addColumn}
            style={[styles.ctrlPill, { backgroundColor: theme.pillBg }]}
          >
            <Plus size={11} color={theme.textSecondary} strokeWidth={2.2} />
            <Text style={[styles.ctrlText, { color: theme.textSecondary }]}>
              Columna
            </Text>
          </Pressable>

          {safeRows.length > 1 ? (
            <Pressable
              onPress={removeLastRow}
              style={[styles.ctrlPill, { backgroundColor: theme.pillBg }]}
            >
              <Minus size={11} color={theme.textMuted} strokeWidth={2} />
              <Text style={[styles.ctrlText, { color: theme.textMuted }]}>
                Fila
              </Text>
            </Pressable>
          ) : null}

          {colCount > 1 ? (
            <Pressable
              onPress={removeLastColumn}
              style={[styles.ctrlPill, { backgroundColor: theme.pillBg }]}
            >
              <Minus size={11} color={theme.textMuted} strokeWidth={2} />
              <Text style={[styles.ctrlText, { color: theme.textMuted }]}>
                Col
              </Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={() => onChangeTable(safeRows, !hasHeader)}
            style={[
              styles.ctrlPill,
              {
                backgroundColor: hasHeader
                  ? theme.accentPrimarySoft
                  : theme.pillBg,
              },
            ]}
          >
            <Text
              style={[
                styles.ctrlText,
                {
                  color: hasHeader
                    ? theme.accentPrimaryLink
                    : theme.textMuted,
                },
              ]}
            >
              Encabezado
            </Text>
          </Pressable>
        </View>

        <Pressable
          onPress={onRemoveBlock}
          hitSlop={6}
          style={[styles.trashBtn, { backgroundColor: theme.dangerSoft }]}
        >
          <Trash2 size={11} color={theme.danger} />
        </Pressable>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
  },
  tableInner: {
    minWidth: '100%',
  },
  tr: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  td: {
    width: 150,
    minWidth: 120,
    paddingHorizontal: 10,
    paddingVertical: 7,
    justifyContent: 'center',
  },
  cellInput: {
    fontSize: Platform.OS === 'web' ? 13.5 : 13,
    lineHeight: 19,
    paddingVertical: 1,
  },
  footerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderTopWidth: 1,
  },
  footerLeft: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
    flex: 1,
  },
  ctrlPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  ctrlText: {
    fontSize: 11,
    fontWeight: '600',
  },
  trashBtn: {
    width: 24,
    height: 24,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default NoteSimpleTableBlock;
