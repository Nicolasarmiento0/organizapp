import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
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
  Camera,
  Check,
  CloudUpload,
  Copy,
  DocumentAdd,
  Folder,
  Link,
  Lock,
  Maximize2,
  MoveRight,
  Palette,
  RotateCcw,
  Search,
  Star,
  Trash2,
  Unlock,
  X,
} from '../../components/icons';
import { radii, shadows, spacing, typography } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import { LiquidGlassCard } from '../../components/glass/LiquidGlassCard';
import {
  pickAndCompressImage,
  uploadCompressedImageToR2,
} from '../../services/mediaUpload';
import {
  NOTE_EMOJI_GROUPS,
  NOTE_ICON_COLORS,
  type NotePageIconStyle,
} from './noteDocument';
import {
  NOTE_ICON_CATEGORIES,
  NOTE_ICON_OPTIONS,
  type NoteIconCategory,
} from './noteIcons';
import { NotePageIcon } from './NotePageIcon';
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
  title?: string;
  currentIcon: string;
  currentIconStyle?: NotePageIconStyle | null;
  onSelectIcon: (iconName: string) => void;
  onSelectIconStyle?: (style: NotePageIconStyle) => void;
  onRemoveIcon?: () => void;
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
  title = 'Icono de la página',
  currentIcon,
  currentIconStyle,
  onSelectIcon,
  onSelectIconStyle,
  onRemoveIcon,
  onClose,
}) => {
  const { theme } = useTheme();
  const [tab, setTab] = useState<'icons' | 'emojis' | 'image'>('icons');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | NoteIconCategory>('all');
  const [selectedColor, setSelectedColor] = useState<string | undefined>(
    currentIconStyle?.color
  );
  const [customEmoji, setCustomEmoji] = useState('');
  const [imageUrlInput, setImageUrlInput] = useState(
    currentIconStyle?.kind === 'image' ? currentIconStyle.value : ''
  );
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (visible) {
      setQuery('');
      setCategory('all');
      setSelectedColor(currentIconStyle?.color);
      setCustomEmoji('');
      setImageUrlInput(
        currentIconStyle?.kind === 'image' ? currentIconStyle.value : ''
      );
      if (currentIconStyle?.kind === 'emoji') setTab('emojis');
      else if (currentIconStyle?.kind === 'image') setTab('image');
      else setTab('icons');
    }
  }, [visible, currentIconStyle]);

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

  const emitIconStyle = (style: NotePageIconStyle) => {
    if (onSelectIconStyle) {
      onSelectIconStyle(style);
    } else if (style.kind === 'vector') {
      onSelectIcon(style.value);
    } else if (style.kind === 'emoji') {
      onSelectIcon(`emoji:${style.value}`);
    }
    onClose();
  };

  const handleUploadIconImage = async (source: 'gallery' | 'camera') => {
    try {
      setUploading(true);
      const compressed = await pickAndCompressImage(source, 'icon');
      if (!compressed) return;
      const uploaded = await uploadCompressedImageToR2(compressed);
      emitIconStyle({
        kind: 'image',
        value: uploaded.url,
        imageKey: uploaded.key || undefined,
      });
    } finally {
      setUploading(false);
    }
  };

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
                {title}
              </Text>
              <Pressable onPress={onClose} hitSlop={8}>
                <X size={18} color={theme.textSecondary} strokeWidth={2} />
              </Pressable>
            </View>

            {/* 3 Pestañas: Íconos · Emojis · Imagen */}
            <View style={styles.modeTabsRow}>
              {(
                [
                  { id: 'icons', label: 'Íconos' },
                  { id: 'emojis', label: 'Emojis' },
                  { id: 'image', label: 'Imagen' },
                ] as const
              ).map((t) => {
                const active = tab === t.id;
                return (
                  <Pressable
                    key={t.id}
                    onPress={() => setTab(t.id)}
                    style={[
                      styles.modeTabPill,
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
                        styles.modeTabText,
                        {
                          color: active
                            ? theme.accentPrimaryLink
                            : theme.textSecondary,
                        },
                      ]}
                    >
                      {t.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {tab === 'icons' ? (
              <>
                {/* Paleta de color del ícono (como el birrete naranja de Udla) */}
                <View style={styles.colorSwatchesRow}>
                  {NOTE_ICON_COLORS.map((c) => {
                    const active = selectedColor === c.hex;
                    return (
                      <Pressable
                        key={c.id}
                        onPress={() => setSelectedColor(c.hex)}
                        accessibilityLabel={`Color ${c.label}`}
                        style={[
                          styles.colorSwatchBtn,
                          {
                            backgroundColor: c.hex ?? theme.textSecondary,
                            borderColor: active ? theme.textPrimary : 'transparent',
                          },
                        ]}
                      >
                        {active ? (
                          <Check size={11} color="#FFFFFF" strokeWidth={2.6} />
                        ) : null}
                      </Pressable>
                    );
                  })}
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
                    placeholder="Buscar icono (ej. estudio, calendario, viaje...)"
                    placeholderTextColor={theme.textMuted}
                    style={[styles.searchInput, { color: theme.textPrimary }]}
                    autoCorrect={false}
                    autoCapitalize="none"
                    returnKeyType="search"
                  />
                  {query.length > 0 ? (
                    <Pressable onPress={() => setQuery('')} hitSlop={8}>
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
                      const active =
                        (currentIconStyle?.kind ?? 'vector') === 'vector' &&
                        (currentIconStyle?.value ?? currentIcon) === opt.name;
                      const iconColor =
                        selectedColor ??
                        (active ? theme.accentPrimaryLink : theme.textPrimary);
                      return (
                        <Pressable
                          key={opt.name}
                          onPress={() =>
                            emitIconStyle({
                              kind: 'vector',
                              value: opt.name,
                              color: selectedColor,
                            })
                          }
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
                          <IconComp size={20} color={iconColor} />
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
              </>
            ) : tab === 'emojis' ? (
              <ScrollView
                style={[styles.iconGridScroll, webVerticalScrollStyle]}
                contentContainerStyle={styles.emojiContainer}
                keyboardShouldPersistTaps="handled"
              >
                <View style={styles.customEmojiRow}>
                  <TextInput
                    value={customEmoji}
                    onChangeText={setCustomEmoji}
                    placeholder="O pega cualquier emoji aquí..."
                    placeholderTextColor={theme.textMuted}
                    style={[
                      styles.customEmojiInput,
                      {
                        backgroundColor: theme.inputBg,
                        borderColor: theme.glassBorder,
                        color: theme.textPrimary,
                      },
                    ]}
                  />
                  <Pressable
                    onPress={() => {
                      const clean = customEmoji.trim();
                      if (!clean) return;
                      emitIconStyle({ kind: 'emoji', value: clean });
                    }}
                    style={[
                      styles.applySmallBtn,
                      { backgroundColor: theme.accentPrimary },
                    ]}
                  >
                    <Text style={styles.applySmallBtnText}>Usar</Text>
                  </Pressable>
                </View>

                {NOTE_EMOJI_GROUPS.map((grp) => (
                  <View key={grp.id} style={styles.emojiGroup}>
                    <Text style={[styles.emojiGroupTitle, { color: theme.textMuted }]}>
                      {grp.label}
                    </Text>
                    <View style={styles.emojiGrid}>
                      {grp.emojis.map((em) => (
                        <Pressable
                          key={em}
                          onPress={() => emitIconStyle({ kind: 'emoji', value: em })}
                          style={[
                            styles.emojiTile,
                            {
                              backgroundColor: theme.cardElevated,
                              borderColor: theme.glassBorder,
                            },
                          ]}
                        >
                          <Text style={styles.emojiGlyph}>{em}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                ))}
              </ScrollView>
            ) : (
              <View style={styles.imageIconPane}>
                <Text style={[styles.imageIconHint, { color: theme.textMuted }]}>
                  Sube una foto o logotipo propio (comprimido automáticamente para R2) o pega un enlace.
                </Text>

                <View style={styles.uploadRow}>
                  <Pressable
                    disabled={uploading}
                    onPress={() => void handleUploadIconImage('gallery')}
                    style={[
                      styles.uploadActionBtn,
                      { backgroundColor: theme.accentPrimary },
                    ]}
                  >
                    {uploading ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <CloudUpload size={15} color="#FFFFFF" />
                    )}
                    <Text style={styles.uploadActionText}>
                      {uploading ? 'Subiendo...' : 'Subir imagen'}
                    </Text>
                  </Pressable>

                  {Platform.OS !== 'web' ? (
                    <Pressable
                      disabled={uploading}
                      onPress={() => void handleUploadIconImage('camera')}
                      style={[
                        styles.uploadSecondaryBtn,
                        {
                          backgroundColor: theme.cardElevated,
                          borderColor: theme.glassBorder,
                        },
                      ]}
                    >
                      <Camera size={15} color={theme.textPrimary} />
                      <Text style={[styles.uploadSecondaryText, { color: theme.textPrimary }]}>
                        Cámara
                      </Text>
                    </Pressable>
                  ) : null}
                </View>

                <View style={styles.customEmojiRow}>
                  <View
                    style={[
                      styles.searchBox,
                      {
                        flex: 1,
                        marginBottom: 0,
                        backgroundColor: theme.inputBg,
                        borderColor: theme.glassBorder,
                      },
                    ]}
                  >
                    <Link size={14} color={theme.textMuted} strokeWidth={2} />
                    <TextInput
                      value={imageUrlInput}
                      onChangeText={setImageUrlInput}
                      placeholder="https://.../icono.png"
                      placeholderTextColor={theme.textMuted}
                      autoCapitalize="none"
                      style={[styles.searchInput, { color: theme.textPrimary }]}
                    />
                  </View>
                  <Pressable
                    onPress={() => {
                      const clean = imageUrlInput.trim();
                      if (!clean) return;
                      emitIconStyle({ kind: 'image', value: clean });
                    }}
                    style={[
                      styles.applySmallBtn,
                      { backgroundColor: theme.accentPrimary },
                    ]}
                  >
                    <Text style={styles.applySmallBtnText}>Aplicar</Text>
                  </Pressable>
                </View>
              </View>
            )}

            {onRemoveIcon && currentIconStyle ? (
              <Pressable
                onPress={() => {
                  onRemoveIcon();
                  onClose();
                }}
                style={[styles.removeIconFooterBtn, { borderTopColor: theme.divider }]}
              >
                <Trash2 size={13} color={theme.danger} />
                <Text style={[styles.removeIconFooterText, { color: theme.danger }]}>
                  Quitar ícono
                </Text>
              </Pressable>
            ) : null}
          </LiquidGlassCard>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

export interface NotePageMenuModalProps {
  visible: boolean;
  page: NotePageRecord | null;
  fullWidth: boolean;
  focusMode: boolean;
  hasCover: boolean;
  isPinProtected: boolean;
  showSubpagesFooter: boolean;
  copiedMarkdown: boolean;
  onToggleFullWidth: () => void;
  onToggleFocusMode: () => void;
  onOpenCoverPicker: () => void;
  onOpenIconPicker: () => void;
  onTogglePinFavorite: () => void;
  onTogglePinLock: () => void;
  onOpenRemovePin: () => void;
  onCreateSubpage: () => void;
  onOpenMove: () => void;
  onDuplicate: () => void;
  onCopyMarkdown: () => void;
  onToggleSubpagesFooter: () => void;
  onDelete: () => void;
  onClose: () => void;
}

export const NotePageMenuModal: React.FC<NotePageMenuModalProps> = ({
  visible,
  page,
  fullWidth,
  focusMode,
  hasCover,
  isPinProtected,
  showSubpagesFooter,
  copiedMarkdown,
  onToggleFullWidth,
  onToggleFocusMode,
  onOpenCoverPicker,
  onOpenIconPicker,
  onTogglePinFavorite,
  onTogglePinLock,
  onOpenRemovePin,
  onCreateSubpage,
  onOpenMove,
  onDuplicate,
  onCopyMarkdown,
  onToggleSubpagesFooter,
  onDelete,
  onClose,
}) => {
  const { theme } = useTheme();
  if (!page) return null;

  const runAndClose = (fn: () => void) => {
    onClose();
    fn();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, webModalBackdropSafeStyle]}
        onPress={onClose}
      >
        <Pressable style={styles.menuSheetWrap} onPress={(e) => e.stopPropagation()}>
          <LiquidGlassCard variant="floating" style={[styles.card, shadows.floatingDock]}>
            <View style={styles.headerRow}>
              <Text style={[styles.title, { color: theme.textPrimary }]} numberOfLines={1}>
                Opciones de página
              </Text>
              <Pressable onPress={onClose} hitSlop={8}>
                <X size={18} color={theme.textSecondary} strokeWidth={2} />
              </Pressable>
            </View>

            <View style={styles.menuList}>
              <Pressable
                onPress={() => runAndClose(onToggleFullWidth)}
                style={styles.menuItem}
              >
                <Maximize2 size={15} color={theme.textSecondary} strokeWidth={2} />
                <Text style={[styles.menuItemText, { color: theme.textPrimary }]}>
                  Ancho completo
                </Text>
                <Text style={[styles.menuBadge, { color: fullWidth ? theme.accentPrimaryLink : theme.textMuted }]}>
                  {fullWidth ? 'Activo' : 'Normal'}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => runAndClose(onToggleFocusMode)}
                style={styles.menuItem}
              >
                <Maximize2 size={15} color={theme.textSecondary} strokeWidth={2} />
                <Text style={[styles.menuItemText, { color: theme.textPrimary }]}>
                  {focusMode ? 'Salir de modo enfoque' : 'Modo enfoque'}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => runAndClose(onOpenCoverPicker)}
                style={styles.menuItem}
              >
                <Palette size={15} color={theme.textSecondary} />
                <Text style={[styles.menuItemText, { color: theme.textPrimary }]}>
                  {hasCover ? 'Cambiar portada' : 'Añadir portada'}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => runAndClose(onOpenIconPicker)}
                style={styles.menuItem}
              >
                <NotePageIcon page={page} size={15} defaultColor={theme.textSecondary} />
                <Text style={[styles.menuItemText, { color: theme.textPrimary }]}>
                  Cambiar ícono / color / foto
                </Text>
              </Pressable>

              <View style={[styles.menuDivider, { backgroundColor: theme.divider }]} />

              <Pressable
                onPress={() => runAndClose(onTogglePinFavorite)}
                style={styles.menuItem}
              >
                <Star size={15} color={page.isPinned ? '#F59E0B' : theme.textSecondary} />
                <Text style={[styles.menuItemText, { color: theme.textPrimary }]}>
                  {page.isPinned ? 'Quitar de Favoritos' : 'Añadir a Favoritos'}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => runAndClose(onCreateSubpage)}
                style={styles.menuItem}
              >
                <DocumentAdd size={15} color={theme.textSecondary} />
                <Text style={[styles.menuItemText, { color: theme.textPrimary }]}>
                  Crear subpágina dentro
                </Text>
              </Pressable>

              <Pressable
                onPress={() => runAndClose(onOpenMove)}
                style={styles.menuItem}
              >
                <MoveRight size={15} color={theme.textSecondary} strokeWidth={2} />
                <Text style={[styles.menuItemText, { color: theme.textPrimary }]}>
                  Mover a otra página
                </Text>
              </Pressable>

              <Pressable
                onPress={() => runAndClose(onDuplicate)}
                style={styles.menuItem}
              >
                <Copy size={15} color={theme.textSecondary} />
                <Text style={[styles.menuItemText, { color: theme.textPrimary }]}>
                  Duplicar página
                </Text>
              </Pressable>

              <Pressable
                onPress={() => runAndClose(onCopyMarkdown)}
                style={styles.menuItem}
              >
                {copiedMarkdown ? (
                  <Check size={15} color={theme.success} strokeWidth={2.2} />
                ) : (
                  <Copy size={15} color={theme.textSecondary} />
                )}
                <Text style={[styles.menuItemText, { color: theme.textPrimary }]}>
                  Copiar como Markdown
                </Text>
              </Pressable>

              <Pressable
                onPress={() => runAndClose(onToggleSubpagesFooter)}
                style={styles.menuItem}
              >
                <Folder size={15} color={theme.textSecondary} />
                <Text style={[styles.menuItemText, { color: theme.textPrimary }]}>
                  Subpáginas al pie
                </Text>
                <Text style={[styles.menuBadge, { color: theme.textMuted }]}>
                  {showSubpagesFooter ? 'Visible' : 'Oculto'}
                </Text>
              </Pressable>

              <View style={[styles.menuDivider, { backgroundColor: theme.divider }]} />

              <Pressable
                onPress={() => runAndClose(onTogglePinLock)}
                style={styles.menuItem}
              >
                <Lock size={15} color={isPinProtected ? theme.accentPrimaryLink : theme.textSecondary} />
                <Text style={[styles.menuItemText, { color: theme.textPrimary }]}>
                  {isPinProtected ? 'Bloquear con PIN ahora' : 'Proteger con PIN'}
                </Text>
              </Pressable>

              {isPinProtected ? (
                <Pressable
                  onPress={() => runAndClose(onOpenRemovePin)}
                  style={styles.menuItem}
                >
                  <Unlock size={15} color={theme.textSecondary} />
                  <Text style={[styles.menuItemText, { color: theme.textPrimary }]}>
                    Quitar protección PIN
                  </Text>
                </Pressable>
              ) : null}

              <Pressable
                onPress={() => runAndClose(onDelete)}
                style={styles.menuItem}
              >
                <Trash2 size={15} color={theme.danger} />
                <Text style={[styles.menuItemText, { color: theme.danger }]}>
                  Mover a la papelera
                </Text>
              </Pressable>
            </View>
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
                    <NotePageIcon
                      page={dest}
                      size={15}
                      defaultColor={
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
                deletedPages.map((item) => (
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
                    <NotePageIcon
                      page={item}
                      size={16}
                      defaultColor={theme.textSecondary}
                    />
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
                ))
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
  menuSheetWrap: {
    width: '100%',
    maxWidth: 360,
  },
  card: {
    borderRadius: radii.xl,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.sm,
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
    fontSize: 16.5,
    ...typography.cardTitle,
  },
  subtitle: {
    fontSize: 12,
    marginTop: 1,
  },
  modeTabsRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: spacing.sm,
  },
  modeTabPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  modeTabText: {
    fontSize: 12,
    fontWeight: '600',
  },
  colorSwatchesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 7,
    marginBottom: spacing.sm,
  },
  colorSwatchBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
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
    fontSize: Platform.OS === 'web' ? 15 : 13,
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
    maxHeight: 300,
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
  emojiContainer: {
    gap: 12,
    paddingBottom: 6,
  },
  customEmojiRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  customEmojiInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: 11,
    paddingVertical: 8,
    fontSize: 14,
  },
  applySmallBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radii.md,
  },
  applySmallBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '600',
  },
  emojiGroup: {
    gap: 6,
  },
  emojiGroupTitle: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  emojiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  emojiTile: {
    width: 42,
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiGlyph: {
    fontSize: 21,
  },
  imageIconPane: {
    gap: 12,
    paddingVertical: 6,
  },
  imageIconHint: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  uploadRow: {
    flexDirection: 'row',
    gap: 8,
  },
  uploadActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  uploadActionText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  uploadSecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  uploadSecondaryText: {
    fontSize: 13,
    fontWeight: '600',
  },
  menuList: {
    gap: 2,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: 9,
  },
  menuItemText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '500',
  },
  menuBadge: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  menuDivider: {
    height: 1,
    marginVertical: 4,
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
  removeIconFooterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
  },
  removeIconFooterText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
});
