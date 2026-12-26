import { useCallback, useEffect, useMemo, useState } from 'react';
import type { NotePageRecord, TaskRecord } from '@organiza/shared/schema';
import {
  createLocalId,
  localStore,
  nextMonotonicTimestamp,
  notifyDatabaseChanged,
  subscribeDatabaseChanges,
} from '../../db/client';
import { triggerBackgroundSync } from '../../db/sync';
import { getStoredItem, saveStoredItem } from '../../services/storage';
import { insertTaskOfflineFirst } from '../today';
import {
  createBlock,
  loadDocumentForPage,
  sanitizeLegacyNotePageRecord,
  serializeBlocksToMarkdown,
  type NoteBlock,
} from './noteBlocks';
import {
  encodeFallbackPageIcon,
  parseNoteMeta,
  serializeDocumentV2Json,
  type NotePageIconStyle,
  type NotePageMeta,
} from './noteDocument';
import {
  instantiateNoteTemplate,
  type NoteTemplateId,
} from './noteTemplates';
import {
  buildNoteTree,
  getBreadcrumbTrail,
  getDescendantIds,
  getDirectChildren,
  getNoteDisplayTitle,
  type NoteTreeNode,
} from './noteTree';
import {
  mergeTagsPreservingPinLock,
  parseRawNoteTags,
  setNotePinLockedInTags,
} from './notePinLock';

const RECENT_VISITS_STORAGE_KEY = 'organiza_notes_recent_visits_v1';

export type NotesWorkspaceView = 'home' | 'library' | 'agenda' | 'page';

export interface CreateNotePageInput {
  title: string;
  contentMarkdown?: string;
  blocksJson?: string | null;
  meta?: NotePageMeta;
  blocks?: NoteBlock[];
  icon?: string;
  tags?: string[];
  isPinned?: boolean;
  parentId?: string | null;
  sortOrder?: number;
  userId?: string;
}

export interface UpdateNotePageInput {
  title?: string;
  contentMarkdown?: string;
  blocksJson?: string | null;
  icon?: string;
  tags?: string[];
  isPinned?: boolean;
  parentId?: string | null;
  sortOrder?: number;
}

export function insertNotePageOfflineFirst(input: CreateNotePageInput): NotePageRecord {
  const now = nextMonotonicTimestamp();
  const initialBlocks = input.blocks ?? (input.blocksJson ? null : [createBlock('paragraph', { text: '' })]);
  const computedBlocksJson =
    input.blocksJson !== undefined
      ? input.blocksJson
      : serializeDocumentV2Json(input.meta ?? {}, initialBlocks ?? [createBlock('paragraph', { text: '' })]);
  const computedMarkdown =
    input.contentMarkdown !== undefined
      ? input.contentMarkdown
      : initialBlocks
        ? serializeBlocksToMarkdown(initialBlocks)
        : '';
  const fallbackIcon = input.meta?.iconStyle
    ? encodeFallbackPageIcon(input.meta.iconStyle, input.icon)
    : input.icon ?? 'FileText';

  const record: NotePageRecord = {
    id: createLocalId(),
    userId: input.userId || localStore.getActiveUserId(),
    parentId: input.parentId ?? null,
    title: input.title.trim(),
    icon: fallbackIcon,
    contentMarkdown: computedMarkdown,
    blocksJson: computedBlocksJson,
    tags: JSON.stringify(input.tags ?? ['Notas']),
    isPinned: input.isPinned ?? false,
    sortOrder: input.sortOrder ?? 0,
    isDirty: true,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  };

  localStore.upsertNotePage(record);
  notifyDatabaseChanged();
  triggerBackgroundSync();
  return record;
}

export function sanitizeLegacyNotePagesInStore(): number {
  const allPages = localStore.getNotePages();
  let cleanedCount = 0;

  for (const page of allPages) {
    const patch = sanitizeLegacyNotePageRecord(page);
    if (!patch) continue;
    localStore.updateNotePage(page.id, {
      ...patch,
      isDirty: true,
      updatedAt: nextMonotonicTimestamp(page.updatedAt),
    });
    cleanedCount += 1;
  }

  if (cleanedCount > 0) {
    notifyDatabaseChanged();
    triggerBackgroundSync();
  }

  return cleanedCount;
}

/**
 * Hook Offline-First para Workspace estilo Notion:
 * Vista Home / Biblioteca / Agenda / Página, Recientes, Favoritos, Árbol infinito,
 * NoteDocumentV2 (Portadas, Íconos con color/emoji/imagen, Propiedades, Bloques avanzados, Bases de datos).
 */
export function useNotesWorkspace(userId = '') {
  const [pages, setPages] = useState<NotePageRecord[]>(() => localStore.getNotePages());
  const [deletedPages, setDeletedPages] = useState<NotePageRecord[]>(() =>
    localStore.getDeletedNotePages()
  );
  const [tasks, setTasks] = useState<TaskRecord[]>(() => localStore.getTasks());
  const [activeView, setActiveView] = useState<NotesWorkspaceView>('home');
  const [activePageId, setActivePageId] = useState<string | null>(() => {
    const initial = localStore.getNotePages();
    return initial[0]?.id ?? null;
  });
  const [recentVisits, setRecentVisits] = useState<Record<string, number>>({});

  useEffect(() => {
    let mounted = true;
    void getStoredItem(RECENT_VISITS_STORAGE_KEY).then((raw) => {
      if (!mounted || !raw) return;
      try {
        const parsed = JSON.parse(raw) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const clean: Record<string, number> = {};
          for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
            if (typeof v === 'number' && Number.isFinite(v)) {
              clean[k] = v;
            }
          }
          setRecentVisits(clean);
        }
      } catch {
        // Ignorar JSON corrupto
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const recordPageVisit = useCallback((pageId: string) => {
    const now = Date.now();
    setRecentVisits((prev) => {
      const next = { ...prev, [pageId]: now };
      // Mantener las últimas 60 visitas para evitar crecimiento indefinido
      const entries = Object.entries(next).sort((a, b) => b[1] - a[1]).slice(0, 60);
      const trimmed = Object.fromEntries(entries);
      void saveStoredItem(RECENT_VISITS_STORAGE_KEY, JSON.stringify(trimmed));
      return trimmed;
    });
  }, []);

  const openPage = useCallback(
    (pageId: string) => {
      setActivePageId(pageId);
      setActiveView('page');
      recordPageVisit(pageId);
    },
    [recordPageVisit]
  );

  const refreshAll = useCallback(() => {
    const nextPages = localStore.getNotePages();
    const nextDeleted = localStore.getDeletedNotePages();
    const nextTasks = localStore.getTasks();
    setPages(nextPages);
    setDeletedPages(nextDeleted);
    setTasks(nextTasks);
    setActivePageId((prevId) => {
      if (prevId && nextPages.some((p) => p.id === prevId)) {
        return prevId;
      }
      return nextPages[0]?.id ?? null;
    });
  }, []);

  useEffect(() => {
    return subscribeDatabaseChanges(refreshAll);
  }, [refreshAll]);

  useEffect(() => {
    sanitizeLegacyNotePagesInStore();
  }, [pages]);

  const activePage = useMemo(
    () => pages.find((p) => p.id === activePageId) ?? pages[0] ?? null,
    [pages, activePageId]
  );

  const pinnedPages = useMemo(
    () => pages.filter((p) => p.isPinned),
    [pages]
  );

  const recentPages = useMemo(() => {
    return [...pages].sort((a, b) => {
      const scoreA = Math.max(recentVisits[a.id] ?? 0, a.updatedAt);
      const scoreB = Math.max(recentVisits[b.id] ?? 0, b.updatedAt);
      return scoreB - scoreA;
    });
  }, [pages, recentVisits]);

  const tree: NoteTreeNode[] = useMemo(() => buildNoteTree(pages), [pages]);

  const breadcrumbs = useMemo(
    () => getBreadcrumbTrail(pages, activePage?.id ?? null),
    [pages, activePage?.id]
  );

  const activeSubpages = useMemo(
    () => (activePage ? getDirectChildren(pages, activePage.id) : []),
    [pages, activePage]
  );

  const linkedTasksByBlockId = useMemo<Record<string, TaskRecord>>(() => {
    if (!activePage) return {};
    const map: Record<string, TaskRecord> = {};
    for (const task of tasks) {
      if (task.sourcePageId === activePage.id && task.sourceBlockId) {
        map[task.sourceBlockId] = task;
      }
    }
    return map;
  }, [tasks, activePage?.id]);

  const createPage = useCallback(
    (input: CreateNotePageInput) => {
      const created = insertNotePageOfflineFirst({ ...input, userId });
      setActivePageId(created.id);
      setActiveView('page');
      recordPageVisit(created.id);
      return created;
    },
    [userId, recordPageVisit]
  );

  const createSubpageRecord = useCallback(
    (parentId: string | null, title = '', initialMeta?: NotePageMeta) => {
      const siblings = localStore
        .getNotePages()
        .filter((p) => (p.parentId ?? null) === parentId);
      const initialBlocks = [createBlock('paragraph', { text: '' })];
      return insertNotePageOfflineFirst({
        title: title.trim(),
        parentId,
        icon: 'FileText',
        meta: initialMeta,
        blocks: initialBlocks,
        tags: ['Subpágina'],
        isPinned: false,
        sortOrder: siblings.length,
        userId,
      });
    },
    [userId]
  );

  const createSubpage = useCallback(
    (parentId: string, title = '', initialMeta?: NotePageMeta) => {
      const created = createSubpageRecord(parentId, title, initialMeta);
      setActivePageId(created.id);
      setActiveView('page');
      recordPageVisit(created.id);
      return created;
    },
    [createSubpageRecord, recordPageVisit]
  );

  const createFromTemplate = useCallback(
    (templateId: NoteTemplateId, parentId: string | null = null) => {
      const tpl = instantiateNoteTemplate(templateId);
      const created = insertNotePageOfflineFirst({
        title: tpl.title,
        icon: tpl.icon,
        tags: tpl.tags,
        meta: tpl.meta,
        blocks: tpl.blocks,
        contentMarkdown: tpl.contentMarkdown,
        parentId,
        isPinned: false,
        userId,
      });
      setActivePageId(created.id);
      setActiveView('page');
      recordPageVisit(created.id);
      return created;
    },
    [userId, recordPageVisit]
  );

  const updatePage = useCallback((pageId: string, input: UpdateNotePageInput) => {
    const existing = localStore.getNotePageById(pageId);
    const patch: Partial<NotePageRecord> = {
      isDirty: true,
      updatedAt: nextMonotonicTimestamp(existing?.updatedAt),
    };
    if (input.title !== undefined) {
      patch.title = input.title.trim();
    }
    if (input.contentMarkdown !== undefined) {
      patch.contentMarkdown = input.contentMarkdown;
    }
    if (input.blocksJson !== undefined) {
      patch.blocksJson = input.blocksJson;
    }
    if (input.icon !== undefined) {
      patch.icon = input.icon;
    }
    if (input.tags !== undefined) {
      patch.tags = mergeTagsPreservingPinLock(input.tags, existing?.tags);
    }
    if (input.isPinned !== undefined) {
      patch.isPinned = input.isPinned;
    }
    if (input.parentId !== undefined) {
      patch.parentId = input.parentId;
    }
    if (input.sortOrder !== undefined) {
      patch.sortOrder = input.sortOrder;
    }

    localStore.updateNotePage(pageId, patch);
    notifyDatabaseChanged();
    triggerBackgroundSync();
  }, []);

  const updatePageMarkdown = useCallback(
    (pageId: string, title: string, contentMarkdown: string) => {
      updatePage(pageId, { title, contentMarkdown });
    },
    [updatePage]
  );

  const updatePageBlocks = useCallback(
    (
      pageId: string,
      title: string,
      blocks: NoteBlock[],
      metaOverride?: NotePageMeta
    ) => {
      const existing = localStore.getNotePageById(pageId);
      const nextMeta = metaOverride ?? parseNoteMeta(existing);
      const contentMarkdown = serializeBlocksToMarkdown(blocks);
      const blocksJson = serializeDocumentV2Json(nextMeta, blocks);
      updatePage(pageId, { title, contentMarkdown, blocksJson });
    },
    [updatePage]
  );

  const updatePageMeta = useCallback(
    (pageId: string, metaPatch: Partial<NotePageMeta>) => {
      const existing = localStore.getNotePageById(pageId);
      if (!existing) return;
      const doc = loadDocumentForPage(existing);
      const nextMeta: NotePageMeta = {
        ...doc.meta,
        ...metaPatch,
      };
      const blocksJson = serializeDocumentV2Json(nextMeta, doc.blocks);
      const nextIcon =
        metaPatch.iconStyle !== undefined
          ? encodeFallbackPageIcon(metaPatch.iconStyle, existing.icon)
          : undefined;
      updatePage(pageId, {
        blocksJson,
        ...(nextIcon !== undefined ? { icon: nextIcon } : {}),
      });
    },
    [updatePage]
  );

  const updatePageIconStyle = useCallback(
    (pageId: string, iconStyle: NotePageIconStyle) => {
      updatePageMeta(pageId, { iconStyle });
    },
    [updatePageMeta]
  );

  const promoteBlockToTask = useCallback(
    (page: NotePageRecord, block: NoteBlock): TaskRecord | null => {
      const cleanTitle = block.text.trim();
      if (!cleanTitle) return null;

      const existing = localStore
        .getTasks()
        .find((t) => t.sourcePageId === page.id && t.sourceBlockId === block.id);
      if (existing) {
        return existing;
      }

      return insertTaskOfflineFirst({
        title: cleanTitle,
        notes: `Desde nota: ${getNoteDisplayTitle(page)}`,
        category: 'today',
        priority: 2,
        sourcePageId: page.id,
        sourceBlockId: block.id,
        userId,
      });
    },
    [userId]
  );

  const togglePinPage = useCallback((pageId: string) => {
    const current = localStore.getNotePageById(pageId);
    if (!current) return;
    localStore.updateNotePage(pageId, {
      isPinned: !current.isPinned,
      isDirty: true,
      updatedAt: nextMonotonicTimestamp(current.updatedAt),
    });
    notifyDatabaseChanged();
    triggerBackgroundSync();
  }, []);

  const setPagePinLocked = useCallback((pageId: string, locked: boolean) => {
    const current = localStore.getNotePageById(pageId);
    if (!current) return;
    localStore.updateNotePage(pageId, {
      tags: setNotePinLockedInTags(current.tags, locked),
      isDirty: true,
      updatedAt: nextMonotonicTimestamp(current.updatedAt),
    });
    notifyDatabaseChanged();
    triggerBackgroundSync();
  }, []);

  const duplicatePage = useCallback(
    (pageId: string) => {
      const source = localStore.getNotePageById(pageId);
      if (!source) return null;
      const parsedTags = parseRawNoteTags(source.tags);
      const tagsToCopy = parsedTags.length > 0 ? parsedTags : ['Notas'];
      const sanitizedSource = sanitizeLegacyNotePageRecord(source);
      const created = insertNotePageOfflineFirst({
        title: `${getNoteDisplayTitle(source)} (Copia)`,
        contentMarkdown: sanitizedSource?.contentMarkdown ?? source.contentMarkdown,
        blocksJson: sanitizedSource?.blocksJson ?? source.blocksJson,
        icon: source.icon,
        tags: tagsToCopy,
        isPinned: false,
        parentId: source.parentId,
        sortOrder: source.sortOrder + 1,
        userId,
      });
      setActivePageId(created.id);
      setActiveView('page');
      recordPageVisit(created.id);
      return created;
    },
    [userId, recordPageVisit]
  );

  const movePage = useCallback((pageId: string, newParentId: string | null) => {
    const allPages = localStore.getNotePages();
    if (newParentId) {
      const blockedIds = getDescendantIds(allPages, pageId);
      if (blockedIds.has(newParentId)) {
        return false;
      }
    }
    const current = localStore.getNotePageById(pageId);
    localStore.updateNotePage(pageId, {
      parentId: newParentId,
      isDirty: true,
      updatedAt: nextMonotonicTimestamp(current?.updatedAt),
    });
    notifyDatabaseChanged();
    triggerBackgroundSync();
    return true;
  }, []);

  const deletePage = useCallback(
    (pageId: string) => {
      const allActive = localStore.getNotePages();
      const target = allActive.find((p) => p.id === pageId);
      const subtreeIds = getDescendantIds(allActive, pageId);

      for (const id of subtreeIds) {
        const page = localStore.getNotePageById(id);
        const now = nextMonotonicTimestamp(page?.updatedAt);
        localStore.updateNotePage(id, {
          deletedAt: now,
          isPinned: false,
          isDirty: true,
          updatedAt: now,
        });
      }

      if (activePageId && subtreeIds.has(activePageId)) {
        const remaining = allActive.filter((p) => !subtreeIds.has(p.id));
        const fallbackParent =
          target?.parentId && remaining.some((p) => p.id === target.parentId)
            ? target.parentId
            : remaining[0]?.id ?? null;
        setActivePageId(fallbackParent);
        if (!fallbackParent) {
          setActiveView('home');
        }
      }

      notifyDatabaseChanged();
      triggerBackgroundSync();
    },
    [activePageId]
  );

  const restorePage = useCallback(
    (pageId: string) => {
      const target = localStore.getNotePageById(pageId);
      if (!target) return;
      const parent = target.parentId
        ? localStore.getNotePageById(target.parentId)
        : undefined;
      const restoredParentId =
        parent && !parent.deletedAt ? target.parentId : null;

      localStore.updateNotePage(pageId, {
        deletedAt: null,
        parentId: restoredParentId,
        isDirty: true,
        updatedAt: nextMonotonicTimestamp(target.updatedAt),
      });
      setActivePageId(pageId);
      setActiveView('page');
      recordPageVisit(pageId);
      notifyDatabaseChanged();
      triggerBackgroundSync();
    },
    [recordPageVisit]
  );

  const searchPages = useCallback((query: string, limit = 20): NotePageRecord[] => {
    return localStore.searchNotePages(query, limit);
  }, []);

  return {
    pages,
    deletedPages,
    pinnedPages,
    recentPages,
    recentVisits,
    tree,
    activeView,
    setActiveView,
    activePage,
    activePageId,
    setActivePageId,
    openPage,
    recordPageVisit,
    breadcrumbs,
    activeSubpages,
    linkedTasksByBlockId,
    createPage,
    createSubpage,
    createSubpageRecord,
    createFromTemplate,
    updatePage,
    updatePageMarkdown,
    updatePageBlocks,
    updatePageMeta,
    updatePageIconStyle,
    promoteBlockToTask,
    togglePinPage,
    setPagePinLocked,
    duplicatePage,
    movePage,
    deletePage,
    restorePage,
    searchPages,
  };
}
