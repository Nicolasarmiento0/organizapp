import React, { useEffect, useState } from 'react';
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
import {
  Camera,
  CloudUpload,
  Gallery,
  Link,
  Palette,
  Trash2,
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
  webModalBackdropSafeStyle,
  webVerticalScrollStyle,
} from '../../utils/webSafeArea';
import {
  NOTE_COVER_PRESETS,
  type NotePageCover,
} from './noteDocument';
import { NoteCoverSurface } from './NotePageIcon';

export interface NoteCoverHeaderProps {
  pageId?: string | null;
  cover?: NotePageCover | null;
  compact?: boolean;
  onChangeCover: (cover: NotePageCover | null, targetPageId?: string | null) => void;
  pickerOpen: boolean;
  onOpenPicker: () => void;
  onClosePicker: () => void;
}

const POSITION_STEPS = [20, 50, 80] as const;

export const NoteCoverHeader: React.FC<NoteCoverHeaderProps> = ({
  pageId = null,
  cover,
  compact = false,
  onChangeCover,
  pickerOpen,
  onOpenPicker,
  onClosePicker,
}) => {
  const { theme, isDark } = useTheme();
  const [tab, setTab] = useState<'gallery' | 'upload' | 'url'>('gallery');
  const [urlInput, setUrlInput] = useState(
    cover?.type === 'image' ? cover.value : ''
  );
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (pickerOpen) {
      setUrlInput(cover?.type === 'image' ? cover.value : '');
    }
  }, [pickerOpen, cover?.type, cover?.value]);

  const handleCyclePosition = () => {
    if (!cover || cover.type !== 'image') return;
    const current = cover.positionY ?? 50;
    const idx = POSITION_STEPS.indexOf(current as 20 | 50 | 80);
    const nextPos = POSITION_STEPS[(idx + 1) % POSITION_STEPS.length] ?? 50;
    onChangeCover({ ...cover, positionY: nextPos });
  };

  const handleUploadCover = async (source: 'gallery' | 'camera') => {
    const targetPageId = pageId;
    try {
      setUploading(true);
      const compressed = await pickAndCompressImage(source, 'cover');
      if (!compressed) return;
      // Preview inmediata vinculada a la página origen
      onChangeCover(
        {
          type: 'image',
          value: compressed.dataUrl,
          positionY: 50,
        },
        targetPageId
      );
      onClosePicker();
      const uploaded = await uploadCompressedImageToR2(compressed);
      onChangeCover(
        {
          type: 'image',
          value: uploaded.url,
          imageKey: uploaded.key || undefined,
          positionY: 50,
        },
        targetPageId
      );
    } finally {
      setUploading(false);
    }
  };

  const handleApplyUrl = () => {
    const clean = urlInput.trim();
    if (!clean) return;
    onChangeCover({
      type: 'image',
      value: clean,
      positionY: 50,
    });
    onClosePicker();
  };

  const controlBg = isDark
    ? 'rgba(15, 17, 21, 0.72)'
    : 'rgba(255, 255, 255, 0.86)';
  const controlBorder = isDark
    ? 'rgba(255, 255, 255, 0.16)'
    : 'rgba(15, 17, 21, 0.10)';

  return (
    <>
      {cover ? (
        <NoteCoverSurface
          cover={cover}
          style={[styles.banner, compact && styles.bannerCompact]}
        >
          <View style={styles.bannerOverlayControls}>
            <Pressable
              onPress={onOpenPicker}
              style={[
                styles.coverActionBtn,
                { backgroundColor: controlBg, borderColor: controlBorder },
              ]}
            >
              <Gallery size={12} color={theme.textPrimary} />
              <Text style={[styles.coverActionText, { color: theme.textPrimary }]}>
                Cambiar portada
              </Text>
            </Pressable>

            {cover.type === 'image' ? (
              <Pressable
                onPress={handleCyclePosition}
                style={[
                  styles.coverActionBtn,
                  { backgroundColor: controlBg, borderColor: controlBorder },
                ]}
              >
                <Text style={[styles.coverActionText, { color: theme.textPrimary }]}>
                  Encuadre ({cover.positionY ?? 50}%)
                </Text>
              </Pressable>
            ) : null}

            <Pressable
              onPress={() => onChangeCover(null)}
              accessibilityLabel="Quitar portada"
              style={[
                styles.coverActionIconBtn,
                { backgroundColor: controlBg, borderColor: controlBorder },
              ]}
            >
              <Trash2 size={12} color={theme.textSecondary} />
            </Pressable>
          </View>
        </NoteCoverSurface>
      ) : null}

      <Modal
        visible={pickerOpen}
        transparent
        animationType="fade"
        onRequestClose={onClosePicker}
      >
        <Pressable
          style={[styles.backdrop, webModalBackdropSafeStyle]}
          onPress={onClosePicker}
        >
          <Pressable style={styles.sheetWrap} onPress={(e) => e.stopPropagation()}>
            <LiquidGlassCard variant="floating" style={[styles.card, shadows.floatingDock]}>
              <View style={styles.modalHeader}>
                <View style={styles.modalTitleRow}>
                  <Palette size={17} color={theme.accentPrimaryLink} />
                  <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
                    Portada de página
                  </Text>
                </View>
                <Pressable onPress={onClosePicker} hitSlop={8}>
                  <X size={18} color={theme.textSecondary} strokeWidth={2} />
                </Pressable>
              </View>

              {/* Tabs */}
              <View style={styles.tabsRow}>
                {(
                  [
                    { id: 'gallery', label: 'Galería' },
                    { id: 'upload', label: 'Subir imagen' },
                    { id: 'url', label: 'Enlace URL' },
                  ] as const
                ).map((t) => {
                  const active = tab === t.id;
                  return (
                    <Pressable
                      key={t.id}
                      onPress={() => setTab(t.id)}
                      style={[
                        styles.tabPill,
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
                          styles.tabPillText,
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

              {tab === 'gallery' ? (
                <ScrollView
                  style={[styles.presetsScroll, webVerticalScrollStyle]}
                  contentContainerStyle={styles.presetsGrid}
                >
                  {NOTE_COVER_PRESETS.map((preset) => {
                    const selected =
                      cover?.value === preset.id || cover?.value === preset.value;
                    return (
                      <Pressable
                        key={preset.id}
                        onPress={() => {
                          onChangeCover({
                            type: preset.type,
                            value: preset.type === 'gradient' ? preset.id : preset.value,
                            positionY: 50,
                          });
                          onClosePicker();
                        }}
                        style={[
                          styles.presetTile,
                          {
                            borderColor: selected
                              ? theme.accentPrimary
                              : theme.glassBorder,
                          },
                        ]}
                      >
                        <NoteCoverSurface
                          cover={{
                            type: preset.type,
                            value: preset.type === 'gradient' ? preset.id : preset.value,
                          }}
                          style={styles.presetSwatch}
                        />
                        <Text
                          style={[styles.presetLabel, { color: theme.textSecondary }]}
                          numberOfLines={1}
                        >
                          {preset.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : tab === 'upload' ? (
                <View style={styles.uploadPane}>
                  <Text style={[styles.uploadHint, { color: theme.textMuted }]}>
                    Tu imagen se comprime automáticamente a WebP (~120 KB) y se sincroniza en Cloudflare R2.
                  </Text>
                  <View style={styles.uploadButtonsRow}>
                    <Pressable
                      disabled={uploading}
                      onPress={() => void handleUploadCover('gallery')}
                      style={[
                        styles.uploadBtnPrimary,
                        { backgroundColor: theme.accentPrimary },
                      ]}
                    >
                      {uploading ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <CloudUpload size={16} color="#FFFFFF" />
                      )}
                      <Text style={styles.uploadBtnPrimaryText}>
                        {uploading ? 'Subiendo...' : 'Elegir imagen'}
                      </Text>
                    </Pressable>

                    {Platform.OS !== 'web' ? (
                      <Pressable
                        disabled={uploading}
                        onPress={() => void handleUploadCover('camera')}
                        style={[
                          styles.uploadBtnSecondary,
                          {
                            backgroundColor: theme.cardElevated,
                            borderColor: theme.glassBorder,
                          },
                        ]}
                      >
                        <Camera size={15} color={theme.textPrimary} />
                        <Text
                          style={[
                            styles.uploadBtnSecondaryText,
                            { color: theme.textPrimary },
                          ]}
                        >
                          Cámara
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              ) : (
                <View style={styles.urlPane}>
                  <View
                    style={[
                      styles.urlInputBox,
                      {
                        backgroundColor: theme.inputBg,
                        borderColor: theme.glassBorder,
                      },
                    ]}
                  >
                    <Link size={15} color={theme.textMuted} strokeWidth={2} />
                    <TextInput
                      value={urlInput}
                      onChangeText={setUrlInput}
                      placeholder="https://images.unsplash.com/..."
                      placeholderTextColor={theme.textMuted}
                      autoCapitalize="none"
                      autoCorrect={false}
                      style={[styles.urlInput, { color: theme.textPrimary }]}
                    />
                  </View>
                  <Pressable
                    onPress={handleApplyUrl}
                    style={[
                      styles.uploadBtnPrimary,
                      { backgroundColor: theme.accentPrimary },
                    ]}
                  >
                    <Text style={styles.uploadBtnPrimaryText}>Aplicar portada</Text>
                  </Pressable>
                </View>
              )}

              {cover ? (
                <Pressable
                  onPress={() => {
                    onChangeCover(null);
                    onClosePicker();
                  }}
                  style={[styles.removeCoverBtn, { borderTopColor: theme.divider }]}
                >
                  <Trash2 size={13} color={theme.danger} />
                  <Text style={[styles.removeCoverText, { color: theme.danger }]}>
                    Quitar portada actual
                  </Text>
                </Pressable>
              ) : null}
            </LiquidGlassCard>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  banner: {
    width: '100%',
    height: 176,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    justifyContent: 'flex-end',
    alignItems: 'flex-end',
    padding: 12,
  },
  bannerCompact: {
    height: 136,
    borderRadius: 0,
  },
  bannerOverlayControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  coverActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  coverActionIconBtn: {
    width: 28,
    height: 26,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverActionText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.56)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
  },
  sheetWrap: {
    width: '100%',
    maxWidth: 480,
  },
  card: {
    borderRadius: radii.xl,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  modalTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalTitle: {
    fontSize: 16,
    ...typography.cardTitle,
  },
  tabsRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: spacing.md,
  },
  tabPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  tabPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  presetsScroll: {
    maxHeight: 290,
  },
  presetsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingBottom: 4,
  },
  presetTile: {
    width: '48%',
    borderRadius: 12,
    borderWidth: 1.5,
    overflow: 'hidden',
    paddingBottom: 6,
    gap: 5,
  },
  presetSwatch: {
    height: 54,
    width: '100%',
  },
  presetLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    paddingHorizontal: 8,
  },
  uploadPane: {
    gap: 14,
    paddingVertical: 8,
  },
  uploadHint: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  uploadButtonsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  uploadBtnPrimary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 11,
  },
  uploadBtnPrimaryText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  uploadBtnSecondary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 11,
    borderWidth: 1,
  },
  uploadBtnSecondaryText: {
    fontSize: 13,
    fontWeight: '600',
  },
  urlPane: {
    gap: 12,
    paddingVertical: 6,
  },
  urlInputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 11,
    paddingVertical: Platform.OS === 'ios' ? 10 : 7,
  },
  urlInput: {
    flex: 1,
    fontSize: Platform.OS === 'web' ? 15 : 13,
    minWidth: 0,
  },
  removeCoverBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
  },
  removeCoverText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
});

export default NoteCoverHeader;
