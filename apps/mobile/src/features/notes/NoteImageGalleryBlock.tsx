import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  ChevronLeft,
  ChevronRight,
  Gallery,
  GalleryAdd,
  Trash2,
  X,
} from '../../components/icons';
import { createLocalId } from '../../db/seedData';
import {
  pickAndCompressMultipleImages,
  uploadCompressedImageToR2,
} from '../../services/mediaUpload';
import { radii, shadows, spacing } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import { webModalBackdropSafeStyle } from '../../utils/webSafeArea';
import type { NoteGalleryItem } from './noteBlocks';

export interface NoteImageGalleryBlockProps {
  items: NoteGalleryItem[];
  isFocused: boolean;
  onFocus: () => void;
  onChangeItems: (nextItems: NoteGalleryItem[]) => void;
  onRemoveBlock: () => void;
}

export const NoteImageGalleryBlock: React.FC<NoteImageGalleryBlockProps> = ({
  items,
  isFocused,
  onFocus,
  onChangeItems,
  onRemoveBlock,
}) => {
  const { theme, isDark } = useTheme();
  const { width } = useWindowDimensions();
  const [uploading, setUploading] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const subtleBorder = isDark
    ? 'rgba(255, 255, 255, 0.08)'
    : 'rgba(15, 17, 21, 0.08)';
  const cols = width >= 720 ? 3 : 2;
  const tileWidth = cols === 3 ? '31.8%' : '48.2%';

  const handleAddPhotos = async () => {
    onFocus();
    try {
      setUploading(true);
      const picked = await pickAndCompressMultipleImages('inline');
      if (picked.length === 0) return;

      const draftItems: NoteGalleryItem[] = picked.map((img) => ({
        id: createLocalId(),
        url: img.dataUrl,
        sizeKb: Math.max(1, Math.round(img.sizeBytes / 1024)),
        status: 'uploading',
        caption: '',
      }));

      let currentList = [...items, ...draftItems];
      onChangeItems(currentList);

      for (let i = 0; i < picked.length; i += 1) {
        const compressed = picked[i]!;
        const draft = draftItems[i]!;
        const uploaded = await uploadCompressedImageToR2(compressed);
        currentList = currentList.map((entry) =>
          entry.id === draft.id
            ? {
                ...entry,
                url: uploaded.url,
                key: uploaded.key || undefined,
                sizeKb: Math.max(1, Math.round(uploaded.sizeBytes / 1024)),
                status: uploaded.uploadedToR2 ? 'r2' : 'local',
              }
            : entry
        );
        onChangeItems(currentList);
      }
    } finally {
      setUploading(false);
    }
  };

  const handleRemovePhoto = (id: string) => {
    onChangeItems(items.filter((item) => item.id !== id));
  };

  const handleUpdateCaption = (id: string, caption: string) => {
    onChangeItems(
      items.map((item) => (item.id === id ? { ...item, caption } : item))
    );
  };

  const activeLightboxItem =
    lightboxIndex !== null ? items[lightboxIndex] ?? null : null;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: isDark
            ? 'rgba(255, 255, 255, 0.025)'
            : 'rgba(15, 17, 21, 0.02)',
          borderColor: isFocused ? theme.accentPrimaryBorder : subtleBorder,
        },
      ]}
    >
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Gallery size={14} color={theme.accentPrimaryLink} />
          <Text style={[styles.headerTitle, { color: theme.textSecondary }]}>
            Galería de imágenes ({items.length})
          </Text>
        </View>

        <View style={styles.headerActions}>
          <Pressable
            disabled={uploading}
            onPress={() => void handleAddPhotos()}
            style={[
              styles.addBtn,
              {
                backgroundColor: theme.accentPrimarySoft,
                borderColor: theme.accentPrimaryBorder,
              },
            ]}
          >
            {uploading ? (
              <ActivityIndicator size="small" color={theme.accentPrimaryLink} />
            ) : (
              <GalleryAdd size={12} color={theme.accentPrimaryLink} />
            )}
            <Text style={[styles.addBtnText, { color: theme.accentPrimaryLink }]}>
              {uploading ? 'Subiendo...' : 'Añadir fotos'}
            </Text>
          </Pressable>

          <Pressable
            onPress={onRemoveBlock}
            hitSlop={6}
            style={[styles.trashBtn, { backgroundColor: theme.dangerSoft }]}
          >
            <Trash2 size={12} color={theme.danger} />
          </Pressable>
        </View>
      </View>

      {items.length === 0 ? (
        <Pressable
          onPress={() => void handleAddPhotos()}
          style={[styles.emptyDrop, { borderColor: subtleBorder }]}
        >
          <GalleryAdd size={20} color={theme.textMuted} />
          <Text style={[styles.emptyText, { color: theme.textMuted }]}>
            Toca para agregar una o varias imágenes a esta página
          </Text>
        </Pressable>
      ) : (
        <View style={styles.grid}>
          {items.map((item, idx) => (
            <View
              key={item.id}
              style={[
                styles.tile,
                {
                  width: tileWidth,
                  backgroundColor: theme.card,
                  borderColor: subtleBorder,
                },
              ]}
            >
              <Pressable
                onPress={() => {
                  onFocus();
                  setLightboxIndex(idx);
                }}
                style={styles.thumbWrap}
              >
                <Image
                  source={{ uri: item.url }}
                  style={styles.thumbImg}
                  resizeMode="cover"
                />
                <Pressable
                  onPress={(e) => {
                    e.stopPropagation();
                    handleRemovePhoto(item.id);
                  }}
                  hitSlop={6}
                  style={styles.removeTileBtn}
                >
                  <X size={11} color="#FFFFFF" strokeWidth={2.5} />
                </Pressable>
              </Pressable>

              <TextInput
                value={item.caption ?? ''}
                onFocus={onFocus}
                onChangeText={(txt) => handleUpdateCaption(item.id, txt)}
                placeholder="Pie de foto..."
                placeholderTextColor={theme.textMuted}
                style={[styles.tileCaptionInput, { color: theme.textSecondary }]}
              />
            </View>
          ))}
        </View>
      )}

      {/* Lightbox con navegación */}
      <Modal
        visible={Boolean(activeLightboxItem)}
        transparent
        animationType="fade"
        onRequestClose={() => setLightboxIndex(null)}
      >
        <Pressable
          style={[styles.lightboxBackdrop, webModalBackdropSafeStyle]}
          onPress={() => setLightboxIndex(null)}
        >
          <Pressable
            style={[styles.lightboxInner, shadows.floatingDock]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.lightboxTop}>
              <Text style={styles.lightboxMeta}>
                Foto {(lightboxIndex ?? 0) + 1} de {items.length}
                {activeLightboxItem?.sizeKb
                  ? ` · ${activeLightboxItem.sizeKb} KB`
                  : ''}
              </Text>
              <Pressable
                onPress={() => setLightboxIndex(null)}
                style={styles.lightboxIconBtn}
              >
                <X size={18} color="#FFFFFF" strokeWidth={2.2} />
              </Pressable>
            </View>

            {activeLightboxItem ? (
              <Image
                source={{ uri: activeLightboxItem.url }}
                style={styles.lightboxImg}
                resizeMode="contain"
              />
            ) : null}

            <View style={styles.lightboxBottom}>
              <Pressable
                disabled={!items.length}
                onPress={() =>
                  setLightboxIndex((prev) =>
                    prev === null
                      ? 0
                      : (prev - 1 + items.length) % items.length
                  )
                }
                style={styles.lightboxIconBtn}
              >
                <ChevronLeft size={18} color="#FFFFFF" strokeWidth={2.2} />
              </Pressable>

              <Text style={styles.lightboxCaption} numberOfLines={2}>
                {activeLightboxItem?.caption || 'Sin pie de foto'}
              </Text>

              <Pressable
                disabled={!items.length}
                onPress={() =>
                  setLightboxIndex((prev) =>
                    prev === null ? 0 : (prev + 1) % items.length
                  )
                }
                style={styles.lightboxIconBtn}
              >
                <ChevronRight size={18} color="#FFFFFF" strokeWidth={2.2} />
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    borderRadius: 13,
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerTitle: {
    fontSize: 12,
    fontWeight: '600',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  addBtnText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  trashBtn: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyDrop: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 10,
    paddingVertical: 20,
    paddingHorizontal: 14,
    alignItems: 'center',
    gap: 6,
  },
  emptyText: {
    fontSize: 12,
    textAlign: 'center',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tile: {
    borderRadius: 10,
    borderWidth: 1,
    overflow: 'hidden',
  },
  thumbWrap: {
    width: '100%',
    height: 128,
    position: 'relative',
  },
  thumbImg: {
    width: '100%',
    height: '100%',
  },
  removeTileBtn: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(15, 17, 21, 0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileCaptionInput: {
    fontSize: 11.5,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.86)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
  },
  lightboxInner: {
    width: '100%',
    maxWidth: 780,
    backgroundColor: '#111318',
    borderRadius: 16,
    padding: 14,
    gap: 12,
  },
  lightboxTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  lightboxMeta: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '600',
  },
  lightboxIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lightboxImg: {
    width: '100%',
    height: 400,
    borderRadius: 10,
  },
  lightboxBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  lightboxCaption: {
    flex: 1,
    color: '#E2E8F0',
    fontSize: 13,
    textAlign: 'center',
  },
});

export default NoteImageGalleryBlock;
