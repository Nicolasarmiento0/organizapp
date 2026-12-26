import React, { useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { NotePageRecord } from '@organiza/shared/schema';
import {
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronRight,
  Home,
  Lock,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
} from '../../components/icons';
import { radii, spacing } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import { isNotePinLocked } from './notePinLock';
import { NotePageIcon } from './NotePageIcon';
import {
  getBreadcrumbTrail,
  getNoteDisplayTitle,
  hasCustomNoteTitle,
  type NoteTreeNode,
} from './noteTree';
import type { NotesUpcomingEventItem } from './noteUpcomingEvents';
import type { NotesWorkspaceView } from './useNotesWorkspace';

export interface NotionSidebarProps {
  pages: NotePageRecord[];
  recentPages: NotePageRecord[];
  pinnedPages: NotePageRecord[];
  tree: NoteTreeNode[];
  upcomingEvents: NotesUpcomingEventItem[];
  activeView: NotesWorkspaceView;
  activePageId: string | null;
  deletedCount: number;
  onSelectView: (view: Exclude<NotesWorkspaceView, 'page'>) => void;
  onSelectPage: (pageId: string) => void;
  onCreatePage: () => void;
  onCreateSubpage: (parentId: string) => void;
  onOpenSpotlight: () => void;
  onOpenTemplates: () => void;
  onOpenTrash: () => void;
  compactHeader?: boolean;
}

export const NotionSidebar: React.FC<NotionSidebarProps> = ({
  pages,
  recentPages,
  pinnedPages,
  tree,
  upcomingEvents,
  activeView,
  activePageId,
  deletedCount,
  onSelectView,
  onSelectPage,
  onCreatePage,
  onCreateSubpage,
  onOpenSpotlight,
  onOpenTemplates,
  onOpenTrash,
  compactHeader = false,
}) => {
  const { theme, isDark } = useTheme();
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [pagesTreeOpen, setPagesTreeOpen] = useState(true);
  const [showAllRecentInline, setShowAllRecentInline] = useState(false);

  const sidebarSurface = isDark ? '#111318' : '#F8F8F7';
  const rowActiveBg = isDark
    ? 'rgba(255, 255, 255, 0.08)'
    : 'rgba(15, 17, 21, 0.06)';
  const rowHoverBg = isDark
    ? 'rgba(255, 255, 255, 0.05)'
    : 'rgba(15, 17, 21, 0.04)';
  const subtleBorder = isDark
    ? 'rgba(255, 255, 255, 0.07)'
    : 'rgba(15, 17, 21, 0.07)';

  useEffect(() => {
    if (!activePageId) return;
    const trail = getBreadcrumbTrail(pages, activePageId);
    if (trail.length <= 1) return;
    setExpandedIds((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const node of trail.slice(0, -1)) {
        if (!next[node.id]) {
          next[node.id] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [activePageId, pages]);

  const toggleExpand = (pageId: string) => {
    setExpandedIds((prev) => ({
      ...prev,
      [pageId]: !(prev[pageId] ?? true),
    }));
  };

  const visibleRecentPages = showAllRecentInline
    ? recentPages.slice(0, 14)
    : recentPages.slice(0, 7);

  const previewEvents = upcomingEvents.slice(0, 3);

  const renderTreeNode = (node: NoteTreeNode): React.ReactNode => {
    const { page, depth, children } = node;
    const isActive = activeView === 'page' && page.id === activePageId;
    const isLocked = isNotePinLocked(page);
    const hasTitle = hasCustomNoteTitle(page);
    const hasChildren = children.length > 0;
    const isExpanded = expandedIds[page.id] ?? depth === 0;
    const indent = Math.min(depth, 5) * 14;

    return (
      <View key={page.id}>
        <Pressable
          onPress={() => onSelectPage(page.id)}
          style={({ pressed }) => [
            styles.navRow,
            {
              paddingLeft: 8 + indent,
              backgroundColor: isActive
                ? rowActiveBg
                : pressed
                  ? rowHoverBg
                  : 'transparent',
            },
          ]}
        >
          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              if (hasChildren) toggleExpand(page.id);
            }}
            hitSlop={6}
            style={styles.chevronHit}
          >
            {hasChildren ? (
              isExpanded ? (
                <ChevronDown size={12} color={theme.textMuted} strokeWidth={2} />
              ) : (
                <ChevronRight size={12} color={theme.textMuted} strokeWidth={2} />
              )
            ) : (
              <View style={[styles.leafDot, { backgroundColor: subtleBorder }]} />
            )}
          </Pressable>

          <View style={styles.iconSlot}>
            <NotePageIcon
              page={page}
              size={15}
              defaultColor={isActive ? theme.textPrimary : theme.textSecondary}
            />
          </View>

          <Text
            style={[
              styles.rowLabel,
              {
                color: !hasTitle
                  ? theme.textMuted
                  : isActive
                    ? theme.textPrimary
                    : theme.textSecondary,
                fontWeight: isActive ? '600' : '500',
              },
            ]}
            numberOfLines={1}
          >
            {getNoteDisplayTitle(page)}
          </Text>

          {isLocked ? (
            <Lock size={11} color={theme.textMuted} />
          ) : null}

          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              setExpandedIds((prev) => ({ ...prev, [page.id]: true }));
              onCreateSubpage(page.id);
            }}
            hitSlop={6}
            accessibilityLabel={`Crear subpágina en ${getNoteDisplayTitle(page)}`}
            style={({ pressed }) => [
              styles.inlinePlusBtn,
              { backgroundColor: pressed ? rowHoverBg : 'transparent' },
            ]}
          >
            <Plus size={12} color={theme.textMuted} strokeWidth={2} />
          </Pressable>
        </Pressable>

        {hasChildren && isExpanded ? (
          <View style={styles.treeChildren}>
            {children.map((child) => renderTreeNode(child))}
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: sidebarSurface,
          borderColor: subtleBorder,
        },
      ]}
    >
      {/* Buscador estilo Notion ("Buscar o ir a..." + ⌘K) */}
      <Pressable
        onPress={onOpenSpotlight}
        style={({ pressed }) => [
          styles.searchBar,
          {
            backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : '#FFFFFF',
            borderColor: subtleBorder,
            opacity: pressed ? 0.85 : 1,
          },
        ]}
      >
        <Search size={14} color={theme.textMuted} strokeWidth={1.8} />
        <Text
          style={[styles.searchPlaceholder, { color: theme.textMuted }]}
          numberOfLines={1}
          ellipsizeMode="tail"
        >
          Buscar o ir a...
        </Text>
        {Platform.OS === 'web' ? (
          <View
            style={[
              styles.kbdBadge,
              {
                backgroundColor: isDark
                  ? 'rgba(255,255,255,0.07)'
                  : 'rgba(15,17,21,0.06)',
              },
            ]}
          >
            <Text style={[styles.kbdText, { color: theme.textMuted }]}>⌘K</Text>
          </View>
        ) : null}
      </Pressable>

      {/* Switcher superior compacto de 3 íconos (Inicio · Biblioteca · Agenda) */}
      <View style={styles.topIconSwitcher}>
        {(
          [
            { id: 'home', label: 'Inicio', Icon: Home },
            { id: 'library', label: 'Biblioteca', Icon: BookOpen },
            { id: 'agenda', label: 'Agenda', Icon: Calendar },
          ] as const
        ).map(({ id, label, Icon }) => {
          const isActive = activeView === id;
          return (
            <Pressable
              key={id}
              onPress={() => onSelectView(id)}
              accessibilityRole="tab"
              accessibilityLabel={label}
              accessibilityState={{ selected: isActive }}
              style={({ pressed }) => [
                styles.switcherIconBtn,
                {
                  backgroundColor: isActive
                    ? rowActiveBg
                    : pressed
                      ? rowHoverBg
                      : 'transparent',
                },
              ]}
            >
              <Icon
                size={18}
                color={isActive ? theme.textPrimary : theme.textMuted}
              />
            </Pressable>
          );
        })}
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollBody,
          compactHeader && { paddingBottom: spacing.md },
        ]}
      >
        {/* Acciones rápidas planas estilo Notion */}
        <View style={styles.quickActionsGroup}>
          <Pressable
            onPress={onCreatePage}
            style={({ pressed }) => [
              styles.quickActionRow,
              { backgroundColor: pressed ? rowHoverBg : 'transparent' },
            ]}
          >
            <Pencil size={16} color={theme.textSecondary} />
            <Text style={[styles.quickActionText, { color: theme.textPrimary }]}>
              Nueva página
            </Text>
          </Pressable>

          <Pressable
            onPress={onOpenTemplates}
            style={({ pressed }) => [
              styles.quickActionRow,
              { backgroundColor: pressed ? rowHoverBg : 'transparent' },
            ]}
          >
            <Sparkles size={16} color={theme.textSecondary} />
            <Text style={[styles.quickActionText, { color: theme.textPrimary }]}>
              Plantillas
            </Text>
          </Pressable>

          <Pressable
            onPress={() => onSelectView('library')}
            style={({ pressed }) => [
              styles.quickActionRow,
              {
                backgroundColor:
                  activeView === 'library'
                    ? rowActiveBg
                    : pressed
                      ? rowHoverBg
                      : 'transparent',
              },
            ]}
          >
            <BookOpen size={16} color={theme.textSecondary} />
            <Text style={[styles.quickActionText, { color: theme.textPrimary }]}>
              Biblioteca
            </Text>
          </Pressable>
        </View>

        {/* Próximos eventos (vivo desde Calendario y Universidad) */}
        <View style={styles.sectionBlock}>
          <Pressable
            onPress={() => onSelectView('agenda')}
            style={styles.sectionHeaderRow}
          >
            <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
              Próximos eventos
            </Text>
            {upcomingEvents.length > 0 ? (
              <Text style={[styles.sectionCount, { color: theme.textMuted }]}>
                {upcomingEvents.length}
              </Text>
            ) : null}
          </Pressable>

          {previewEvents.length === 0 ? (
            <Pressable
              onPress={() => onSelectView('agenda')}
              style={({ pressed }) => [
                styles.emptyEventRow,
                { backgroundColor: pressed ? rowHoverBg : 'transparent' },
              ]}
            >
              <Calendar size={15} color={theme.textMuted} />
              <Text style={[styles.emptyEventText, { color: theme.textMuted }]}>
                No hay eventos próximos
              </Text>
            </Pressable>
          ) : (
            <View style={styles.sectionList}>
              {previewEvents.map((ev) => (
                <Pressable
                  key={ev.id}
                  onPress={() => onSelectView('agenda')}
                  style={({ pressed }) => [
                    styles.eventRow,
                    { backgroundColor: pressed ? rowHoverBg : 'transparent' },
                  ]}
                >
                  <View
                    style={[styles.eventDot, { backgroundColor: ev.accentColor }]}
                  />
                  <View style={styles.eventTextCol}>
                    <Text
                      style={[styles.eventTitle, { color: theme.textPrimary }]}
                      numberOfLines={1}
                    >
                      {ev.title}
                    </Text>
                    <Text
                      style={[styles.eventMeta, { color: theme.textMuted }]}
                      numberOfLines={1}
                    >
                      {ev.rawDateLabel} · {ev.timeLabel}
                    </Text>
                  </View>
                </Pressable>
              ))}
            </View>
          )}
        </View>

        {/* Recientes (con íconos a color + "... Ver todas") */}
        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
              Recientes
            </Text>
          </View>

          <View style={styles.sectionList}>
            {visibleRecentPages.map((page) => {
              const isActive = activeView === 'page' && page.id === activePageId;
              const isLocked = isNotePinLocked(page);
              const hasTitle = hasCustomNoteTitle(page);
              return (
                <Pressable
                  key={`rec_${page.id}`}
                  onPress={() => onSelectPage(page.id)}
                  style={({ pressed }) => [
                    styles.navRow,
                    {
                      backgroundColor: isActive
                        ? rowActiveBg
                        : pressed
                          ? rowHoverBg
                          : 'transparent',
                    },
                  ]}
                >
                  <View style={styles.iconSlot}>
                    <NotePageIcon
                      page={page}
                      size={16}
                      defaultColor={
                        isActive ? theme.textPrimary : theme.textSecondary
                      }
                    />
                  </View>
                  <Text
                    style={[
                      styles.rowLabel,
                      {
                        color: !hasTitle
                          ? theme.textMuted
                          : isActive
                            ? theme.textPrimary
                            : theme.textSecondary,
                        fontWeight: isActive ? '600' : '500',
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {getNoteDisplayTitle(page)}
                  </Text>
                  {isLocked ? (
                    <Lock size={11} color={theme.textMuted} />
                  ) : null}
                </Pressable>
              );
            })}

            {recentPages.length > 7 ? (
              <Pressable
                onPress={() => {
                  if (!showAllRecentInline) {
                    onSelectView('library');
                  } else {
                    setShowAllRecentInline(false);
                  }
                }}
                style={({ pressed }) => [
                  styles.navRow,
                  { backgroundColor: pressed ? rowHoverBg : 'transparent' },
                ]}
              >
                <View style={styles.iconSlot}>
                  <Text style={[styles.moreDots, { color: theme.textMuted }]}>
                    •••
                  </Text>
                </View>
                <Text style={[styles.moreLabel, { color: theme.textMuted }]}>
                  Ver todas ({pages.length})
                </Text>
              </Pressable>
            ) : pages.length > 0 ? (
              <Pressable
                onPress={() => onSelectView('library')}
                style={({ pressed }) => [
                  styles.navRow,
                  { backgroundColor: pressed ? rowHoverBg : 'transparent' },
                ]}
              >
                <View style={styles.iconSlot}>
                  <Text style={[styles.moreDots, { color: theme.textMuted }]}>
                    •••
                  </Text>
                </View>
                <Text style={[styles.moreLabel, { color: theme.textMuted }]}>
                  Ver todas
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        {/* Favoritos */}
        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
              Favoritos
            </Text>
          </View>

          {pinnedPages.length === 0 ? (
            <View style={styles.emptyFavRow}>
              <Star size={13} color={theme.textMuted} />
              <Text style={[styles.emptyFavText, { color: theme.textMuted }]}>
                Marca páginas con ★
              </Text>
            </View>
          ) : (
            <View style={styles.sectionList}>
              {pinnedPages.map((page) => {
                const isActive = activeView === 'page' && page.id === activePageId;
                const isLocked = isNotePinLocked(page);
                return (
                  <Pressable
                    key={`fav_${page.id}`}
                    onPress={() => onSelectPage(page.id)}
                    style={({ pressed }) => [
                      styles.navRow,
                      {
                        backgroundColor: isActive
                          ? rowActiveBg
                          : pressed
                            ? rowHoverBg
                            : 'transparent',
                      },
                    ]}
                  >
                    <View style={styles.iconSlot}>
                      <NotePageIcon
                        page={page}
                        size={16}
                        defaultColor={
                          isActive ? theme.textPrimary : theme.textSecondary
                        }
                      />
                    </View>
                    <Text
                      style={[
                        styles.rowLabel,
                        {
                          color: isActive
                            ? theme.textPrimary
                            : theme.textSecondary,
                          fontWeight: isActive ? '600' : '500',
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {getNoteDisplayTitle(page)}
                    </Text>
                    {isLocked ? (
                      <Lock size={11} color={theme.textMuted} />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>

        {/* Árbol colapsable de Páginas / Privado */}
        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeaderRow}>
            <Pressable
              onPress={() => setPagesTreeOpen((prev) => !prev)}
              style={styles.treeToggleHeader}
            >
              {pagesTreeOpen ? (
                <ChevronDown size={12} color={theme.textMuted} strokeWidth={2} />
              ) : (
                <ChevronRight size={12} color={theme.textMuted} strokeWidth={2} />
              )}
              <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
                Páginas ({pages.length})
              </Text>
            </Pressable>

            <Pressable
              onPress={onCreatePage}
              hitSlop={6}
              accessibilityLabel="Nueva página"
              style={({ pressed }) => [
                styles.inlinePlusBtn,
                { backgroundColor: pressed ? rowHoverBg : 'transparent' },
              ]}
            >
              <Plus size={13} color={theme.textMuted} strokeWidth={2} />
            </Pressable>
          </View>

          {pagesTreeOpen ? (
            <View style={styles.sectionList}>
              {tree.map((rootNode) => renderTreeNode(rootNode))}
            </View>
          ) : null}
        </View>
      </ScrollView>

      {/* Pie ultra-discreto: Papelera */}
      {deletedCount > 0 ? (
        <View style={[styles.footerArea, { borderTopColor: subtleBorder }]}>
          <Pressable
            onPress={onOpenTrash}
            style={({ pressed }) => [
              styles.trashRow,
              { backgroundColor: pressed ? rowHoverBg : 'transparent' },
            ]}
          >
            <Trash2 size={14} color={theme.textMuted} />
            <Text style={[styles.trashLabel, { color: theme.textSecondary }]}>
              Papelera
            </Text>
            <Text style={[styles.trashCount, { color: theme.textMuted }]}>
              {deletedCount}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    borderRadius: radii.xl,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingTop: 10,
    paddingBottom: 8,
    gap: 10,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 11,
    borderWidth: 1,
    minWidth: 0,
  },
  searchPlaceholder: {
    flex: 1,
    minWidth: 0,
    fontSize: 13,
    fontWeight: '400',
  },
  kbdBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    flexShrink: 0,
  },
  kbdText: {
    fontSize: 10,
    fontWeight: '600',
  },
  topIconSwitcher: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 2,
  },
  switcherIconBtn: {
    width: 36,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollBody: {
    gap: 16,
    paddingBottom: 12,
  },
  quickActionsGroup: {
    gap: 2,
  },
  quickActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 9,
  },
  quickActionText: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  sectionBlock: {
    gap: 4,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 9,
    paddingVertical: 2,
  },
  treeToggleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  sectionLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  sectionCount: {
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  sectionList: {
    gap: 1,
  },
  emptyEventRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 9,
  },
  emptyEventText: {
    fontSize: 12.5,
    fontWeight: '400',
  },
  eventRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 9,
  },
  eventDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    flexShrink: 0,
  },
  eventTextCol: {
    flex: 1,
    minWidth: 0,
  },
  eventTitle: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  eventMeta: {
    fontSize: 10.5,
    marginTop: 1,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 9,
    paddingVertical: 6.5,
    borderRadius: 9,
    minWidth: 0,
  },
  chevronHit: {
    width: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  leafDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  iconSlot: {
    width: 19,
    height: 19,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rowLabel: {
    flex: 1,
    minWidth: 0,
    fontSize: 13.5,
  },
  moreDots: {
    fontSize: 10,
    letterSpacing: 1,
    fontWeight: '700',
  },
  moreLabel: {
    flex: 1,
    minWidth: 0,
    fontSize: 13,
    fontWeight: '500',
  },
  emptyFavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  emptyFavText: {
    fontSize: 12,
  },
  treeChildren: {
    gap: 1,
  },
  inlinePlusBtn: {
    width: 22,
    height: 22,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  footerArea: {
    borderTopWidth: 1,
    paddingTop: 6,
  },
  trashRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 9,
  },
  trashLabel: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '500',
  },
  trashCount: {
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
});

export default NotionSidebar;
