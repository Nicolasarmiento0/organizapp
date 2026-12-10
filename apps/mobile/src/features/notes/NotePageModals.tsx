import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { NotePageRecord } from '@organiza/shared/schema';
import {
  Folder,
  Lock,
  RotateCcw,
  Search,
  Trash2,
  X,
} from '../../components/icons';
import { radii, shadows, spacing, typography } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import { LiquidGlassCard } from '../../components/glass/LiquidGlassCard';
import {
  NOTE_ICON_CATEGORIES,
  NOTE_ICON_OPTIONS,
  resolveNoteIcon,
  type NoteIconCategory,
} from './noteIcons';
import { isNotePinLocked } from './notePinLock';
import {
  buildNoteTree,
  flattenNoteTree,
  getDescendantIds,
  getNoteDisplayTitle,
} from './noteTree';
import {
  webModalBackdropSafeStyle,
  webVerticalScrollStyle,
} from '../../utils/webSafeArea';

export interface NoteIconPickerModalProps {
  visible: boolean;
  currentIcon: string;
  onSelectIcon: (iconName: string) => void;
  onClose: () => void;
}

function normalizeIconSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export const NoteIconPickerModal: React.FC<NoteIconPickerModalProps> = ({
  visible,
  currentIcon,
  onSelectIcon,
  onClose,
}) => {
  const { theme } = useTheme();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | NoteIconCategory>('all');

  useEffect(() => {
    if (visible) {
      setQuery('');
      setCategory('all');
    }
  }, [visible]);

  const filteredIcons = useMemo(() => {
    const normalizedQuery = normalizeIconSearch(query);
    return NOTE_ICON_OPTIONS.filter((opt) => {
      if (category !== 'all' && opt.category !== category) {
        return false;
      }
      if (!normalizedQuery) return true;
      if (normalizeIconSearch(opt.label).includes(normalizedQuery)) return true;
      if (normalizeIconSearch(opt.name).includes(normalizedQuery)) return true;
      return opt.keywords.some((kw) =>
        normalizeIconSearch(kw).includes(normalizedQuery)
      );
    });
  }, [category, query]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, webModalBackdropSafeStyle]}
        onPress={onClose}
      >
        <Pressable style={styles.sheetWrap} onPress={(e) => e.stopPropagation()}>
          <LiquidGlassCard variant="floating" style={[styles.card, shadows.floatingDock]}>
            <View style={styles.headerRow}>
              <Text style={[styles.title, { color: theme.textPrimary }]}>
                Icono de la página
              </Text>
              <Pressable onPress={onClose} hitSlop={8}>
                <X size={18} color={theme.textSecondary} strokeWidth={2} />
              </Pressable>
            </View>

            <View
              style={[
                styles.searchBox,
                {
                  backgroundColor: theme.inputBg,
                  borderColor: theme.glassBorder,
                },
              ]}
            >
              <Search size={15} color={theme.textMuted} strokeWidth={2} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Buscar icono (ej. avión, finanzas...)"
                placeholderTextColor={theme.textMuted}
                style={[styles.searchInput, { color: theme.textPrimary }]}
                autoCorrect={false}
                autoCapitalize="none"
                returnKeyType="search"
              />
              {query.length > 0 ? (
                <Pressable
                  onPress={() => setQuery('')}
                  hitSlop={8}
                  accessibilityLabel="Limpiar búsqueda de iconos"
                >
                  <X size={14} color={theme.textMuted} strokeWidth={2} />
                </Pressable>
              ) : null}
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.categoryStrip}
              contentContainerStyle={styles.categoryContent}
            >
              {NOTE_ICON_CATEGORIES.map((cat) => {
                const active = category === cat.id;
                return (
                  <Pressable
                    key={cat.id}
                    onPress={() => setCategory(cat.id)}
                    style={[
                      styles.categoryPill,
                      {
                        backgroundColor: active
                          ? theme.accentPrimarySoft
                          : theme.cardElevated,
                        borderColor: active
                          ? theme.accentPrimaryBorder
                          : theme.glassBorder,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.categoryPillText,
                        {
                          color: active
                            ? theme.accentPrimaryLink
                            : theme.textSecondary,
                        },
                      ]}
                    >
                      {cat.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <ScrollView
              style={[styles.iconGridScroll, webVerticalScrollStyle]}
              contentContainerStyle={styles.iconGrid}
              showsVerticalScrollIndicator={Platform.OS === 'web'}
              keyboardShouldPersistTaps="handled"
            >
              {filteredIcons.length === 0 ? (
                <Text style={[styles.emptyIconsText, { color: theme.textMuted }]}>
                  No hay iconos que coincidan con "{query.trim()}".
                </Text>
              ) : (
                filteredIcons.map((opt) => {
                  const IconComp = opt.icon;
                  const active = opt.name === currentIcon;
                  return (
                    <Pressable
                      key={opt.name}
                      onPress={() => {
                        onSelectIcon(opt.name);
                        onClose();
                      }}
                      style={[
                        styles.iconTile,
                        {
                          backgroundColor: active
                            ? theme.accentPrimarySoft
                            : theme.cardElevated,
                          borderColor: active
                            ? theme.accentPrimaryBorder
                            : theme.glassBorder,
                        },
                      ]}
                    >
                      <IconComp
                        size={20}
                        color={active ? theme.accentPrimaryLink : theme.textPrimary}
                      />
                      <Text
                        style={[
                          styles.iconLabel,
                          {
                            color: active
                              ? theme.accentPrimaryLink
                              : theme.textSecondary,
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })
              )}
            </ScrollView>
          </LiquidGlassCard>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

export interface NoteMoveModalProps {
  visible: boolean;
  page: NotePageRecord | null;
  allPages: NotePageRecord[];
  onMove: (newParentId: string | null) => void;
  onClose: () => void;
}

export const NoteMoveModal: React.FC<NoteMoveModalProps> = ({
  visible,
  page,
  allPages,
  onMove,
  onClose,
}) => {
  const { theme } = useTheme();

  const destinations = useMemo(() => {
    if (!page) return [];
    const blocked = getDescendantIds(allPages, page.id);
    const flat = flattenNoteTree(buildNoteTree(allPages));
    return flat.filter((entry) => !blocked.has(entry.page.id));
  }, [allPages, page]);

  if (!page) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, webModalBackdropSafeStyle]}
        onPress={onClose}
      >
        <Pressable style={styles.sheetWrap} onPress={(e) => e.stopPropagation()}>
          <LiquidGlassCard variant="floating" style={[styles.card, shadows.floatingDock]}>
            <View style={styles.headerRow}>
              <View style={styles.headerTextCol}>
                <Text style={[styles.title, { color: theme.textPrimary }]}>
                  Mover página
                </Text>
                <Text
                  style={[styles.subtitle, { color: theme.textMuted }]}
                  numberOfLines={1}
                >
                  Elige la ubicación de "{getNoteDisplayTitle(page)}"
                </Text>
              </View>
              <Pressable onPress={onClose} hitSlop={8}>
                <X size={18} color={theme.textSecondary} strokeWidth={2} />
              </Pressable>
            </View>

            <ScrollView
              style={[styles.listScroll, webVerticalScrollStyle]}
              contentContainerStyle={styles.listContent}
            >
              <Pressable
                onPress={() => {
                  onMove(null);
                  onClose();
                }}
                style={[
                  styles.destRow,
                  {
                    backgroundColor:
                      page.parentId === null
                        ? theme.accentPrimarySoft
                        : theme.cardElevated,
                    borderColor:
                      page.parentId === null
                        ? theme.accentPrimaryBorder
                        : theme.glassBorder,
                  },
                ]}
              >
                <Folder
                  size={16}
                  color={
                    page.parentId === null
                      ? theme.accentPrimaryLink
                      : theme.textSecondary
                  }
                />
                <Text
                  style={[
                    styles.destTitle,
                    {
                      color:
                        page.parentId === null
                          ? theme.accentPrimaryLink
                          : theme.textPrimary,
                    },
                  ]}
                >
                  Raíz del Workspace (Nivel superior)
                </Text>
              </Pressable>

              {destinations.map(({ page: dest, depth }) => {
                const IconComp = resolveNoteIcon(dest.icon);
                const isCurrentParent = page.parentId === dest.id;
                return (
                  <Pressable
                    key={dest.id}
                    onPress={() => {
                      onMove(dest.id);
                      onClose();
                    }}
                    style={[
                      styles.destRow,
                      {
                        marginLeft: Math.min(depth, 4) * 12,
                        backgroundColor: isCurrentParent
                          ? theme.accentPrimarySoft
                          : theme.cardElevated,
                        borderColor: isCurrentParent
                          ? theme.accentPrimaryBorder
                          : theme.glassBorder,
                      },
                    ]}
                  >
                    <IconComp
                      size={15}
                      color={
                        isCurrentParent
                          ? theme.accentPrimaryLink
                          : theme.textSecondary
                      }
                    />
                    <Text
                      style={[
                        styles.destTitle,
                        {
                          color: isCurrentParent
                            ? theme.accentPrimaryLink
                            : theme.textPrimary,
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {getNoteDisplayTitle(dest)}
                    </Text>
                    {isNotePinLocked(dest) ? (
                      <Lock size={12} color={theme.textMuted} />
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </LiquidGlassCard>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

export interface NoteTrashModalProps {
  visible: boolean;
  deletedPages: NotePageRecord[];
  onRestore: (pageId: string) => void;
  onClose: () => void;
}

export const NoteTrashModal: React.FC<NoteTrashModalProps> = ({
  visible,
  deletedPages,
  onRestore,
  onClose,
}) => {
  const { theme } = useTheme();

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, webModalBackdropSafeStyle]}
        onPress={onClose}
      >
        <Pressable style={styles.sheetWrap} onPress={(e) => e.stopPropagation()}>
          <LiquidGlassCard variant="floating" style={[styles.card, shadows.floatingDock]}>
            <View style={styles.headerRow}>
              <View style={styles.headerLeft}>
                <Trash2 size={18} color={theme.accentPrimaryLink} />
                <View style={styles.headerTextCol}>
                  <Text style={[styles.title, { color: theme.textPrimary }]}>
                    Papelera de Notas
                  </Text>
                  <Text style={[styles.subtitle, { color: theme.textMuted }]}>
                    Recupera páginas eliminadas en 1 toque
                  </Text>
                </View>
              </View>
              <Pressable onPress={onClose} hitSlop={8}>
                <X size={18} color={theme.textSecondary} strokeWidth={2} />
              </Pressable>
            </View>

            <ScrollView
              style={[styles.listScroll, webVerticalScrollStyle]}
              contentContainerStyle={styles.listContent}
            >
              {deletedPages.length === 0 ? (
                <Text style={[styles.emptyTrash, { color: theme.textMuted }]}>
                  La papelera está vacía.
                </Text>
              ) : (
                deletedPages.map((item) => {
                  const IconComp = resolveNoteIcon(item.icon);
                  return (
                    <View
                      key={item.id}
                      style={[
                        styles.trashRow,
                        {
                          backgroundColor: theme.cardElevated,
                          borderColor: theme.glassBorder,
                        },
                      ]}
                    >
                      <IconComp size={16} color={theme.textSecondary} />
                      <Text
                        style={[styles.destTitle, { color: theme.textPrimary }]}
                        numberOfLines={1}
                      >
                        {getNoteDisplayTitle(item)}
                      </Text>
                      {isNotePinLocked(item) ? (
                        <Lock size={12} color={theme.textMuted} />
                      ) : null}
                      <Pressable
                        onPress={() => onRestore(item.id)}
                        style={[
                          styles.restoreBtn,
                          {
                            backgroundColor: theme.accentPrimarySoft,
                            borderColor: theme.accentPrimaryBorder,
                          },
                        ]}
                      >
                        <RotateCcw
                          size={13}
                          color={theme.accentPrimaryLink}
                          strokeWidth={2}
                        />
                        <Text
                          style={[
                            styles.restoreText,
                            { color: theme.accentPrimaryLink },
                          ]}
                          numberOfLines={1}
                          ellipsizeMode="tail"
                        >
                          Restaurar
                        </Text>
                      </Pressable>
                    </View>
                  );
                })
              )}
            </ScrollView>
          </LiquidGlassCard>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.56)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
  },
  sheetWrap: {
    width: '100%',
    maxWidth: 460,
  },
  card: {
    borderRadius: radii.xl,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
    minWidth: 0,
  },
  headerTextCol: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 17,
    ...typography.cardTitle,
  },
  subtitle: {
    fontSize: 12,
    marginTop: 1,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 11,
    paddingVertical: Platform.OS === 'ios' ? 9 : 6,
    borderRadius: radii.md,
    borderWidth: 1,
    marginBottom: spacing.sm,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    fontSize: Platform.OS === 'web' ? 16 : 13,
    paddingVertical: 2,
  },
  categoryStrip: {
    flexGrow: 0,
    marginBottom: spacing.sm,
  },
  categoryContent: {
    gap: 6,
    paddingRight: 4,
  },
  categoryPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  categoryPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  iconGridScroll: {
    maxHeight: 330,
  },
  iconGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    paddingBottom: 2,
  },
  iconTile: {
    width: '23%',
    minWidth: 0,
    overflow: 'hidden',
    paddingVertical: 11,
    paddingHorizontal: 6,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    gap: 5,
  },
  iconLabel: {
    fontSize: 10,
    fontWeight: '600',
  },
  emptyIconsText: {
    width: '100%',
    textAlign: 'center',
    fontSize: 13,
    paddingVertical: spacing.lg,
  },
  listScroll: {
    maxHeight: 340,
  },
  listContent: {
    gap: spacing.xs,
  },
  destRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  destTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 13,
    fontWeight: '600',
  },
  trashRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  restoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
    flexShrink: 0,
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  restoreText: {
    fontSize: 11,
    fontWeight: '700',
    flexShrink: 1,
    minWidth: 0,
  },
  emptyTrash: {
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: spacing.lg,
  },
});
