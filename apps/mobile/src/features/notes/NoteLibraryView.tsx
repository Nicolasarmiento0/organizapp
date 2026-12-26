import React, { useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import type { NotePageRecord } from '@organiza/shared/schema';
import {
  BookOpen,
  LayoutGrid,
  ListCheck,
  Lock,
  Plus,
  Search,
  Sparkles,
  Star,
  X,
} from '../../components/icons';
import { fontFamilies, radii, spacing } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import {
  extractFirstVisualFromPage,
  parseNoteMeta,
  resolveCoverPreset,
} from './noteDocument';
import { NoteCoverSurface, NotePageIcon } from './NotePageIcon';
import { getVisibleNoteTags, isNotePinLocked } from './notePinLock';
import { NOTE_TEMPLATES, type NoteTemplateId } from './noteTemplates';
import {
  getNoteDisplayTitle,
  getNotePreviewText,
  hasCustomNoteTitle,
} from './noteTree';

type LibraryFilter = 'all' | 'favorites' | 'with_visual' | 'locked' | 'templates';
type LibraryLayout = 'gallery' | 'list';

export interface NoteLibraryViewProps {
  pages: NotePageRecord[];
  recentPages: NotePageRecord[];
  onSelectPage: (pageId: string) => void;
  onCreatePage: () => void;
  onTogglePinPage: (pageId: string) => void;
  onSelectTemplate: (templateId: NoteTemplateId) => void;
}

export const NoteLibraryView: React.FC<NoteLibraryViewProps> = ({
  pages,
  recentPages,
  onSelectPage,
  onCreatePage,
  onTogglePinPage,
  onSelectTemplate,
}) => {
  const { theme, isDark } = useTheme();
  const { width } = useWindowDimensions();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [layout, setLayout] = useState<LibraryLayout>('gallery');

  const isWide = width >= 980;
  const subtleBorder = isDark
    ? 'rgba(255, 255, 255, 0.08)'
    : 'rgba(15, 17, 21, 0.08)';
  const cardBg = isDark ? '#15181F' : '#FFFFFF';

  const filteredPages = useMemo(() => {
    const q = query
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();

    return recentPages.filter((page) => {
      if (filter === 'favorites' && !page.isPinned) return false;
      if (filter === 'locked' && !isNotePinLocked(page)) return false;
      if (filter === 'with_visual' && !extractFirstVisualFromPage(page)) {
        return false;
      }
      if (!q) return true;
      const titleNorm = getNoteDisplayTitle(page)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      const tagsNorm = getVisibleNoteTags(page.tags)
        .join(' ')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      return titleNorm.includes(q) || tagsNorm.includes(q);
    });
  }, [recentPages, filter, query]);

  return (
    <View style={styles.root}>
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={styles.titleGroup}>
          <View style={styles.titleWithIcon}>
            <BookOpen size={22} color={theme.accentPrimaryLink} />
            <Text style={[styles.title, { color: theme.textPrimary }]}>
              Biblioteca
            </Text>
          </View>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>
            {pages.length} {pages.length === 1 ? 'página' : 'páginas'} · plantillas y hubs del workspace
          </Text>
        </View>

        <Pressable
          onPress={onCreatePage}
          style={[styles.newBtn, { backgroundColor: theme.accentPrimary }]}
        >
          <Plus size={14} color="#FFFFFF" strokeWidth={2.2} />
          <Text style={styles.newBtnText}>Nueva página</Text>
        </Pressable>
      </View>

      {/* Search + Layout toggle */}
      <View style={styles.controlsRow}>
        <View
          style={[
            styles.searchBox,
            { backgroundColor: cardBg, borderColor: subtleBorder },
          ]}
        >
          <Search size={15} color={theme.textMuted} strokeWidth={1.9} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Filtrar por título o etiqueta..."
            placeholderTextColor={theme.textMuted}
            style={[styles.searchInput, { color: theme.textPrimary }]}
          />
          {query.length > 0 ? (
            <Pressable onPress={() => setQuery('')} hitSlop={6}>
              <X size={14} color={theme.textMuted} strokeWidth={2} />
            </Pressable>
          ) : null}
        </View>

        <View
          style={[
            styles.layoutToggle,
            { backgroundColor: cardBg, borderColor: subtleBorder },
          ]}
        >
          <Pressable
            onPress={() => setLayout('gallery')}
            accessibilityLabel="Vista Galería"
            style={[
              styles.layoutBtn,
              layout === 'gallery' && { backgroundColor: theme.accentPrimarySoft },
            ]}
          >
            <LayoutGrid
              size={15}
              color={
                layout === 'gallery'
                  ? theme.accentPrimaryLink
                  : theme.textMuted
              }
            />
          </Pressable>
          <Pressable
            onPress={() => setLayout('list')}
            accessibilityLabel="Vista Lista"
            style={[
              styles.layoutBtn,
              layout === 'list' && { backgroundColor: theme.accentPrimarySoft },
            ]}
          >
            <ListCheck
              size={15}
              color={
                layout === 'list' ? theme.accentPrimaryLink : theme.textMuted
              }
            />
          </Pressable>
        </View>
      </View>

      {/* Filter pills */}
      <View style={styles.filtersRow}>
        {(
          [
            { id: 'all', label: 'Todas' },
            { id: 'favorites', label: 'Favoritos' },
            { id: 'with_visual', label: 'Con portada / fotos' },
            { id: 'locked', label: 'Con PIN' },
            { id: 'templates', label: 'Plantillas' },
          ] as const
        ).map((item) => {
          const active = filter === item.id;
          return (
            <Pressable
              key={item.id}
              onPress={() => setFilter(item.id)}
              style={[
                styles.filterPill,
                {
                  backgroundColor: active ? theme.accentPrimarySoft : cardBg,
                  borderColor: active ? theme.accentPrimaryBorder : subtleBorder,
                },
              ]}
            >
              <Text
                style={[
                  styles.filterPillText,
                  {
                    color: active ? theme.accentPrimaryLink : theme.textSecondary,
                  },
                ]}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Templates view */}
      {filter === 'templates' ? (
        <View style={styles.galleryGrid}>
          {NOTE_TEMPLATES.map((tpl) => {
            const preset = resolveCoverPreset(tpl.coverPreset);
            return (
              <Pressable
                key={tpl.id}
                onPress={() => onSelectTemplate(tpl.id)}
                style={({ pressed }) => [
                  styles.galleryCard,
                  {
                    width: isWide ? '31.8%' : width >= 620 ? '48.2%' : '100%',
                    backgroundColor: cardBg,
                    borderColor: subtleBorder,
                    opacity: pressed ? 0.88 : 1,
                  },
                ]}
              >
                <NoteCoverSurface
                  cover={preset ? { type: preset.type, value: preset.id } : null}
                  style={styles.galleryCover}
                />
                <View style={styles.galleryBody}>
                  <View style={styles.galleryTitleRow}>
                    <NotePageIcon
                      iconStyle={{
                        kind: 'vector',
                        value: tpl.icon,
                        color: tpl.iconColor,
                      }}
                      size={18}
                    />
                    <Text
                      style={[styles.galleryTitle, { color: theme.textPrimary }]}
                      numberOfLines={1}
                    >
                      {tpl.title}
                    </Text>
                  </View>
                  <Text
                    style={[styles.gallerySnippet, { color: theme.textMuted }]}
                    numberOfLines={2}
                  >
                    {tpl.subtitle}
                  </Text>
                  <View style={styles.tagsRow}>
                    {tpl.previewChips.map((chip) => (
                      <View
                        key={chip}
                        style={[
                          styles.tagPill,
                          { backgroundColor: theme.pillBg, borderColor: subtleBorder },
                        ]}
                      >
                        <Text style={[styles.tagText, { color: theme.textSecondary }]}>
                          {chip}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : filteredPages.length === 0 ? (
        <View
          style={[
            styles.emptyBox,
            { backgroundColor: cardBg, borderColor: subtleBorder },
          ]}
        >
          <Sparkles size={20} color={theme.textMuted} />
          <Text style={[styles.emptyText, { color: theme.textMuted }]}>
            No se encontraron páginas con este filtro.
          </Text>
        </View>
      ) : layout === 'gallery' ? (
        <View style={styles.galleryGrid}>
          {filteredPages.map((page) => {
            const visual = extractFirstVisualFromPage(page);
            const isLocked = isNotePinLocked(page);
            const hasTitle = hasCustomNoteTitle(page);
            const meta = parseNoteMeta(page);
            const snippet = isLocked
              ? 'Contenido protegido con PIN'
              : getNotePreviewText(page) || 'Página vacía lista para escribir...';
            const visibleTags = getVisibleNoteTags(page.tags).slice(0, 2);

            return (
              <Pressable
                key={page.id}
                onPress={() => onSelectPage(page.id)}
                style={({ pressed }) => [
                  styles.galleryCard,
                  {
                    width: isWide ? '31.8%' : width >= 620 ? '48.2%' : '100%',
                    backgroundColor: cardBg,
                    borderColor: subtleBorder,
                    opacity: pressed ? 0.88 : 1,
                  },
                ]}
              >
                <NoteCoverSurface
                  cover={visual?.kind === 'cover' ? visual.cover : null}
                  fallbackImageUrl={visual?.kind === 'image' ? visual.url : null}
                  style={styles.galleryCover}
                >
                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      onTogglePinPage(page.id);
                    }}
                    hitSlop={6}
                    style={[
                      styles.cardStarBtn,
                      {
                        backgroundColor: isDark
                          ? 'rgba(15,17,21,0.58)'
                          : 'rgba(255,255,255,0.82)',
                      },
                    ]}
                  >
                    <Star
                      size={13}
                      color={page.isPinned ? '#F59E0B' : theme.textMuted}
                    />
                  </Pressable>
                </NoteCoverSurface>

                <View style={styles.galleryBody}>
                  <View style={styles.galleryTitleRow}>
                    <NotePageIcon
                      page={page}
                      size={18}
                      defaultColor={theme.textPrimary}
                    />
                    <Text
                      style={[
                        styles.galleryTitle,
                        {
                          color: hasTitle ? theme.textPrimary : theme.textMuted,
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {getNoteDisplayTitle(page)}
                    </Text>
                    {isLocked ? <Lock size={12} color={theme.textMuted} /> : null}
                  </View>

                  <Text
                    style={[styles.gallerySnippet, { color: theme.textMuted }]}
                    numberOfLines={2}
                  >
                    {snippet}
                  </Text>

                  <View style={styles.tagsRow}>
                    {meta.properties?.slice(0, 1).map((prop) =>
                      prop.value ? (
                        <View
                          key={prop.id}
                          style={[
                            styles.tagPill,
                            {
                              backgroundColor: theme.accentPrimarySoft,
                              borderColor: theme.accentPrimaryBorder,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.tagText,
                              { color: theme.accentPrimaryLink },
                            ]}
                            numberOfLines={1}
                          >
                            {String(prop.value)}
                          </Text>
                        </View>
                      ) : null
                    )}
                    {visibleTags.map((tag) => (
                      <View
                        key={tag}
                        style={[
                          styles.tagPill,
                          { backgroundColor: theme.pillBg, borderColor: subtleBorder },
                        ]}
                      >
                        <Text
                          style={[styles.tagText, { color: theme.textSecondary }]}
                          numberOfLines={1}
                        >
                          {tag}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <View
          style={[
            styles.listContainer,
            { backgroundColor: cardBg, borderColor: subtleBorder },
          ]}
        >
          {filteredPages.map((page, idx) => {
            const isLocked = isNotePinLocked(page);
            const hasTitle = hasCustomNoteTitle(page);
            const dateStr = (() => {
              try {
                return new Date(page.updatedAt).toLocaleDateString('es-CL', {
                  day: 'numeric',
                  month: 'short',
                });
              } catch {
                return '';
              }
            })();

            return (
              <Pressable
                key={page.id}
                onPress={() => onSelectPage(page.id)}
                style={({ pressed }) => [
                  styles.listRow,
                  idx > 0 && {
                    borderTopWidth: 1,
                    borderTopColor: subtleBorder,
                  },
                  pressed && { backgroundColor: theme.hoverBg },
                ]}
              >
                <NotePageIcon
                  page={page}
                  size={17}
                  defaultColor={theme.textPrimary}
                />
                <Text
                  style={[
                    styles.listTitle,
                    { color: hasTitle ? theme.textPrimary : theme.textMuted },
                  ]}
                  numberOfLines={1}
                >
                  {getNoteDisplayTitle(page)}
                </Text>
                {isLocked ? <Lock size={12} color={theme.textMuted} /> : null}
                <Text style={[styles.listDate, { color: theme.textMuted }]}>
                  {dateStr}
                </Text>
                <Pressable
                  onPress={(e) => {
                    e.stopPropagation();
                    onTogglePinPage(page.id);
                  }}
                  hitSlop={6}
                >
                  <Star
                    size={14}
                    color={page.isPinned ? '#F59E0B' : theme.textMuted}
                  />
                </Pressable>
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    width: '100%',
    maxWidth: 960,
    alignSelf: 'center',
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.md,
    gap: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 12,
  },
  titleGroup: {
    gap: 3,
  },
  titleWithIcon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 26,
    letterSpacing: -0.5,
    fontFamily: fontFamilies.displayBold,
  },
  subtitle: {
    fontSize: 12.5,
  },
  newBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: radii.pill,
  },
  newBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '600',
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'ios' ? 9 : 7,
    borderRadius: 11,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    fontSize: Platform.OS === 'web' ? 15 : 13.5,
    paddingVertical: 1,
  },
  layoutToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 11,
    borderWidth: 1,
    padding: 3,
    gap: 2,
  },
  layoutBtn: {
    width: 32,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filtersRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  filterPill: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  galleryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  galleryCard: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  galleryCover: {
    height: 82,
    width: '100%',
  },
  cardStarBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  galleryBody: {
    padding: 12,
    gap: 6,
  },
  galleryTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  galleryTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    fontWeight: '600',
  },
  gallerySnippet: {
    fontSize: 12,
    lineHeight: 16.5,
    minHeight: 33,
  },
  tagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
    marginTop: 2,
  },
  tagPill: {
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
    borderWidth: 1,
  },
  tagText: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  listContainer: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  listTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 13.5,
    fontWeight: '500',
  },
  listDate: {
    fontSize: 11.5,
  },
  emptyBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: spacing.xl,
    alignItems: 'center',
    gap: 8,
  },
  emptyText: {
    fontSize: 13,
    textAlign: 'center',
  },
});

export default NoteLibraryView;
