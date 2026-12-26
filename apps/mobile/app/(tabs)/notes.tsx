import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useLocalSearchParams, usePathname, useRouter } from 'expo-router';
import {
  ChevronRight,
  Hash,
  Home,
  ListCheck,
  Lock,
  Maximize2,
  Minimize2,
  Palette,
  PanelLeft,
  Plus,
  Redo,
  Search,
  Sparkles,
  Star,
  Undo,
  Unlock,
  X,
} from '../../src/components/icons';
import { fontFamilies, radii, spacing, typography } from '../../src/theme/tokens';
import { useTheme } from '../../src/theme/ThemeContext';
import { copyTextToClipboard } from '../../src/utils/clipboard';
import {
  compressWebImageFile,
  uploadCompressedImageToR2,
} from '../../src/services/mediaUpload';
import {
  computeChecklistProgress,
  computeNoteMetrics,
  createBlock,
  createPageProperty,
  getDirectChildren,
  getNoteDisplayTitle,
  getNotePreviewText,
  hasCustomNoteTitle,
  isNotePinLocked,
  loadDocumentForPage,
  normalizeEditableNoteTitle,
  NoteAgendaView,
  NoteBlockEditor,
  NoteCoverHeader,
  NoteHomeView,
  NoteIconPickerModal,
  NoteLibraryView,
  NoteMoveModal,
  NotePageIcon,
  NotePageMenuModal,
  NotePinLockView,
  NotePinModal,
  NotePropertiesPanel,
  NoteSpotlightModal,
  NoteTemplatesModal,
  NoteTrashModal,
  NotionSidebar,
  resolveEffectivePageIconStyle,
  serializeBlocksToMarkdown,
  useNoteHistory,
  useNotesUpcomingEvents,
  useNotesWorkspace,
  type DatabaseRow,
  type NoteBlock,
  type NotePageCover,
  type NotePageIconStyle,
  type NotePageMeta,
  type NotePageProperty,
  type NotesUpcomingEventItem,
  type NoteTemplateId,
} from '../../src/features/notes';
import { authClient, resolveActiveUserId } from '../../src/services/authClient';
import { syncWithCloudflareD1 } from '../../src/db/sync';
import {
  PlatformSafeAreaView,
  WEB_TAB_SAFE_EDGES,
  webMobileDockScrollPaddingStyle,
  webOnlyStyle,
  webScreenSafeAreaStyle,
  webVerticalScrollStyle,
} from '../../src/utils/webSafeArea';

interface NoteToastState {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  variant?: 'task' | 'undo' | 'pin';
}

export default function NotesWorkspaceScreen() {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 860;
  const router = useRouter();
  const pathname = usePathname();
  const params = useLocalSearchParams<{ pageId?: string; new?: string }>();
  const { theme, isDark } = useTheme();
  const { data: session } = authClient.useSession();
  const activeUserId = resolveActiveUserId(session?.user?.id);

  const {
    pages,
    deletedPages,
    pinnedPages,
    recentPages,
    tree,
    activeView,
    setActiveView,
    activePage,
    openPage,
    breadcrumbs,
    activeSubpages,
    linkedTasksByBlockId,
    createPage,
    createSubpage,
    createSubpageRecord,
    createFromTemplate,
    updatePage,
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
  } = useNotesWorkspace(activeUserId);

  const upcomingEvents = useNotesUpcomingEvents(14, isDark);

  const {
    canUndo,
    canRedo,
    recordChange,
    undo: popUndoSnapshot,
    redo: popRedoSnapshot,
  } = useNoteHistory(activePage?.id ?? null);

  const initialDoc = activePage
    ? loadDocumentForPage(activePage)
    : { meta: {}, blocks: [createBlock('paragraph')] };

  const [draftTitle, setDraftTitle] = useState(
    activePage ? normalizeEditableNoteTitle(activePage.title) : ''
  );
  const [draftBlocks, setDraftBlocks] = useState<NoteBlock[]>(initialDoc.blocks);
  const [draftMeta, setDraftMeta] = useState<NotePageMeta>(initialDoc.meta);

  const [sidebarOpenDesktop, setSidebarOpenDesktop] = useState(true);
  const [focusMode, setFocusMode] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [spotlightOpen, setSpotlightOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [coverPickerOpen, setCoverPickerOpen] = useState(false);
  const [pageMenuOpen, setPageMenuOpen] = useState(false);
  const [moveModalOpen, setMoveModalOpen] = useState(false);
  const [trashModalOpen, setTrashModalOpen] = useState(false);
  const [removePinModalOpen, setRemovePinModalOpen] = useState(false);
  const [unlockedPageId, setUnlockedPageId] = useState<string | null>(null);
  const [copiedMarkdown, setCopiedMarkdown] = useState(false);
  const [toastState, setToastState] = useState<NoteToastState | null>(null);
  const toastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const titleInputRef = useRef<TextInput>(null);
  const lastAppliedParamPageIdRef = useRef<string | null>(null);
  const lastAppliedNewParamRef = useRef<string | null>(null);

  const isActivePagePinProtected = isNotePinLocked(activePage);
  const isActivePageLocked = Boolean(
    activePage && isActivePagePinProtected && unlockedPageId !== activePage.id
  );

  const draftStateRef = useRef({
    activePage,
    activeView,
    draftTitle: '',
    draftBlocks,
    draftMeta,
    isActivePageLocked: false,
  });
  draftStateRef.current = {
    activePage,
    activeView,
    draftTitle,
    draftBlocks,
    draftMeta,
    isActivePageLocked,
  };

  const anyModalOpen =
    mobileDrawerOpen ||
    spotlightOpen ||
    templatesOpen ||
    iconPickerOpen ||
    coverPickerOpen ||
    pageMenuOpen ||
    moveModalOpen ||
    trashModalOpen ||
    removePinModalOpen;

  const historyActionsRef = useRef<{
    recordChange: typeof recordChange;
    undo: () => void;
    redo: () => void;
    canUndo: boolean;
    canRedo: boolean;
    anyModalOpen: boolean;
    isActivePageLocked: boolean;
  }>({
    recordChange,
    undo: () => {},
    redo: () => {},
    canUndo: false,
    canRedo: false,
    anyModalOpen: false,
    isActivePageLocked: false,
  });

  useEffect(() => {
    return () => {
      if (toastTimeoutRef.current) {
        clearTimeout(toastTimeoutRef.current);
      }
    };
  }, []);

  const headingContrastColor = isDark ? theme.textPrimary : '#111318';
  const notePlaceholderColor = isDark
    ? 'rgba(245, 247, 250, 0.26)'
    : 'rgba(15, 17, 21, 0.28)';
  const subtleBorder = isDark
    ? 'rgba(255, 255, 255, 0.08)'
    : 'rgba(15, 17, 21, 0.08)';
  const canvasSurface = isDark ? '#0D0F14' : '#FFFFFF';

  // Navegación profunda por ?pageId=...
  useEffect(() => {
    const targetId = typeof params.pageId === 'string' ? params.pageId : null;
    if (
      targetId &&
      targetId !== lastAppliedParamPageIdRef.current &&
      pages.some((p) => p.id === targetId)
    ) {
      lastAppliedParamPageIdRef.current = targetId;
      openPage(targetId);
    }
  }, [params.pageId, pages, openPage]);

  // Navegación rápida por ?new=1
  useEffect(() => {
    const rawNew = typeof params.new === 'string' ? params.new.trim() : '';
    if (!rawNew || rawNew === '0' || rawNew === 'false') {
      lastAppliedNewParamRef.current = null;
      return;
    }
    if (lastAppliedNewParamRef.current === rawNew) {
      return;
    }
    lastAppliedNewParamRef.current = rawNew;
    createPage({ title: '', icon: 'FileText' });
    router.replace('/(tabs)/notes');
    const focusTimer = setTimeout(() => {
      titleInputRef.current?.focus();
    }, 140);
    return () => clearTimeout(focusTimer);
  }, [params.new, createPage, router]);

  useEffect(() => {
    if (activePage) {
      const doc = loadDocumentForPage(activePage);
      setDraftTitle(normalizeEditableNoteTitle(activePage.title));
      setDraftBlocks(doc.blocks);
      setDraftMeta(doc.meta);
    } else {
      setDraftTitle('');
      setDraftBlocks([createBlock('paragraph')]);
      setDraftMeta({});
    }
    setUnlockedPageId((prev) => (prev === activePage?.id ? prev : null));
    setRemovePinModalOpen(false);
  }, [activePage?.id]);

  // Refresca portada, ícono, propiedades y contenido si la página se actualiza desde otro dispositivo vía Cloud Sync
  const lastRemoteSyncUpdatedAtRef = useRef<number>(activePage?.updatedAt ?? 0);
  useEffect(() => {
    if (!activePage) return;
    if (activePage.isDirty) {
      lastRemoteSyncUpdatedAtRef.current = activePage.updatedAt;
      return;
    }
    if (activePage.updatedAt > lastRemoteSyncUpdatedAtRef.current) {
      lastRemoteSyncUpdatedAtRef.current = activePage.updatedAt;
      const doc = loadDocumentForPage(activePage);
      setDraftTitle(normalizeEditableNoteTitle(activePage.title));
      setDraftBlocks(doc.blocks);
      setDraftMeta(doc.meta);
    }
  }, [activePage?.id, activePage?.updatedAt, activePage?.isDirty]);

  // Re-bloquea notas protegidas al salir de Notas
  useEffect(() => {
    if (pathname !== '/notes') {
      setUnlockedPageId(null);
      setRemovePinModalOpen(false);
    }
  }, [pathname]);

  // Atajos Web: Cmd+K, Undo/Redo, CapsLock guard, pegar imágenes (Ctrl/Cmd+V) y drag & drop de fotos
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') {
      return undefined;
    }

    let lastTitleBlur: {
      el: HTMLInputElement;
      start: number | null;
      end: number | null;
      at: number;
    } | null = null;

    const getTitleDom = () =>
      titleInputRef.current as unknown as HTMLInputElement | null;

    const handleTitleFocusOut = (event: FocusEvent) => {
      const titleEl = getTitleDom();
      if (titleEl && event.target === titleEl) {
        try {
          lastTitleBlur = {
            el: titleEl,
            start: titleEl.selectionStart,
            end: titleEl.selectionEnd,
            at: Date.now(),
          };
        } catch {
          lastTitleBlur = { el: titleEl, start: null, end: null, at: Date.now() };
        }
      }
    };

    const handleCapsLockTitle = (event: KeyboardEvent) => {
      if (event.key !== 'CapsLock' && event.code !== 'CapsLock') return;
      const titleEl = getTitleDom();
      if (!titleEl || typeof document === 'undefined') return;

      const active = document.activeElement;
      let shouldRestore = false;
      let sel: { start: number | null; end: number | null } = {
        start: null,
        end: null,
      };

      if (active === titleEl) {
        shouldRestore = true;
        try {
          sel = { start: titleEl.selectionStart, end: titleEl.selectionEnd };
        } catch {
          sel = { start: null, end: null };
        }
      } else if (
        lastTitleBlur &&
        lastTitleBlur.el === titleEl &&
        titleEl.isConnected &&
        Date.now() - lastTitleBlur.at < 250 &&
        (active === null || active === document.body)
      ) {
        shouldRestore = true;
        sel = { start: lastTitleBlur.start, end: lastTitleBlur.end };
      }

      if (!shouldRestore) return;

      const restore = () => {
        if (!titleEl.isConnected) return;
        const nowActive = document.activeElement;
        if (nowActive === null || nowActive === document.body) {
          titleEl.focus({ preventScroll: true });
          if (sel.start !== null && sel.end !== null) {
            try {
              titleEl.setSelectionRange(sel.start, sel.end);
            } catch {
              // Ignorar
            }
          }
        }
      };

      requestAnimationFrame(restore);
      window.setTimeout(restore, 40);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSpotlightOpen((prev) => !prev);
        return;
      }

      const actions = historyActionsRef.current;
      if (
        actions.anyModalOpen ||
        actions.isActivePageLocked ||
        draftStateRef.current.activeView !== 'page'
      ) {
        return;
      }

      const key = event.key.toLowerCase();
      if ((event.metaKey || event.ctrlKey) && !event.altKey && key === 'z') {
        if (event.shiftKey) {
          if (actions.canRedo) {
            event.preventDefault();
            actions.redo();
          }
        } else if (actions.canUndo) {
          event.preventDefault();
          actions.undo();
        }
      } else if (event.ctrlKey && !event.metaKey && !event.altKey && key === 'y') {
        if (actions.canRedo) {
          event.preventDefault();
          actions.redo();
        }
      }
    };

    const appendWebImageFile = async (file: File) => {
      const snap = draftStateRef.current;
      if (snap.activeView !== 'page' || !snap.activePage || snap.isActivePageLocked) {
        return;
      }
      const targetPageId = snap.activePage.id;
      const compressed = await compressWebImageFile(file, 'inline');
      const sizeKb = Math.max(1, Math.round(compressed.sizeBytes / 1024));
      const imgBlock = createBlock('image', {
        imageUrl: compressed.dataUrl,
        imageSizeKb: sizeKb,
        imageStatus: 'uploading',
        imageWidthPercent: 100,
        imageAlign: 'center',
      });

      const cur = draftStateRef.current;
      if (cur.activePage?.id !== targetPageId) return;
      const withImg = [...cur.draftBlocks, imgBlock];
      historyActionsRef.current.recordChange(
        targetPageId,
        { title: cur.draftTitle, blocks: cur.draftBlocks },
        { title: cur.draftTitle, blocks: withImg }
      );
      setDraftBlocks(withImg);
      updatePageBlocks(targetPageId, cur.draftTitle, withImg, cur.draftMeta);

      const uploaded = await uploadCompressedImageToR2(compressed);
      const after = draftStateRef.current;
      if (after.activePage?.id !== targetPageId) return;
      const finalized = after.draftBlocks.map((b) =>
        b.id === imgBlock.id
          ? {
              ...b,
              imageUrl: uploaded.url,
              imageKey: uploaded.key || undefined,
              imageSizeKb: Math.max(1, Math.round(uploaded.sizeBytes / 1024)),
              imageStatus: uploaded.uploadedToR2
                ? ('r2' as const)
                : ('local' as const),
            }
          : b
      );
      setDraftBlocks(finalized);
      updatePageBlocks(targetPageId, after.draftTitle, finalized, after.draftMeta);
    };

    const handlePaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (!items) return;
      const imageItem = Array.from(items).find((it) =>
        it.type.startsWith('image/')
      );
      const file = imageItem?.getAsFile();
      const snap = draftStateRef.current;
      if (
        !file ||
        snap.activeView !== 'page' ||
        !snap.activePage ||
        snap.isActivePageLocked
      ) {
        return;
      }
      event.preventDefault();
      void appendWebImageFile(file);
    };

    const handleDragOver = (event: DragEvent) => {
      if (draftStateRef.current.activeView !== 'page') return;
      if (event.dataTransfer?.types?.includes('Files')) {
        event.preventDefault();
      }
    };

    const handleDrop = (event: DragEvent) => {
      const snap = draftStateRef.current;
      if (snap.activeView !== 'page' || !snap.activePage || snap.isActivePageLocked) {
        return;
      }
      const files = Array.from(event.dataTransfer?.files ?? []).filter((f) =>
        f.type.startsWith('image/')
      );
      if (files.length === 0) return;
      event.preventDefault();
      for (const file of files.slice(0, 4)) {
        void appendWebImageFile(file);
      }
    };

    document.addEventListener('focusout', handleTitleFocusOut, true);
    window.addEventListener('keydown', handleCapsLockTitle, true);
    window.addEventListener('keyup', handleCapsLockTitle, true);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('paste', handlePaste);
    window.addEventListener('dragover', handleDragOver);
    window.addEventListener('drop', handleDrop);
    return () => {
      document.removeEventListener('focusout', handleTitleFocusOut, true);
      window.removeEventListener('keydown', handleCapsLockTitle, true);
      window.removeEventListener('keyup', handleCapsLockTitle, true);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('paste', handlePaste);
      window.removeEventListener('dragover', handleDragOver);
      window.removeEventListener('drop', handleDrop);
    };
  }, [updatePageBlocks]);

  const draftMarkdown = useMemo(
    () => serializeBlocksToMarkdown(draftBlocks),
    [draftBlocks]
  );

  const metrics = useMemo(
    () => computeNoteMetrics(draftMarkdown, null),
    [draftMarkdown]
  );

  const checklistStats = useMemo(
    () => computeChecklistProgress(draftBlocks),
    [draftBlocks]
  );

  const showToast = (next: NoteToastState, durationMs = 2600) => {
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current);
    }
    setToastState(next);
    toastTimeoutRef.current = setTimeout(() => {
      setToastState((prev) => (prev === next ? null : prev));
      toastTimeoutRef.current = null;
    }, durationMs);
  };

  const handleUndo = () => {
    const {
      activePage: curPage,
      draftTitle: curTitle,
      draftBlocks: curBlocks,
      draftMeta: curMeta,
    } = draftStateRef.current;
    if (!curPage) return;

    const restored = popUndoSnapshot(curPage.id, {
      title: curTitle,
      blocks: curBlocks,
    });
    if (!restored) return;

    setDraftTitle(restored.title);
    setDraftBlocks(restored.blocks);
    draftStateRef.current = {
      ...draftStateRef.current,
      draftTitle: restored.title,
      draftBlocks: restored.blocks,
    };
    updatePageBlocks(curPage.id, restored.title, restored.blocks, curMeta);
    showToast(
      {
        message: 'Cambio deshecho',
        actionLabel: 'Rehacer',
        onAction: () => historyActionsRef.current.redo(),
        variant: 'undo',
      },
      2800
    );
  };

  const handleRedo = () => {
    const {
      activePage: curPage,
      draftTitle: curTitle,
      draftBlocks: curBlocks,
      draftMeta: curMeta,
    } = draftStateRef.current;
    if (!curPage) return;

    const restored = popRedoSnapshot(curPage.id, {
      title: curTitle,
      blocks: curBlocks,
    });
    if (!restored) return;

    setDraftTitle(restored.title);
    setDraftBlocks(restored.blocks);
    draftStateRef.current = {
      ...draftStateRef.current,
      draftTitle: restored.title,
      draftBlocks: restored.blocks,
    };
    updatePageBlocks(curPage.id, restored.title, restored.blocks, curMeta);
    showToast({ message: 'Cambio rehecho', variant: 'undo' }, 2000);
  };

  historyActionsRef.current = {
    recordChange,
    undo: handleUndo,
    redo: handleRedo,
    canUndo,
    canRedo,
    anyModalOpen,
    isActivePageLocked,
  };

  const handleTitleChange = (nextTitle: string) => {
    const {
      activePage: curPage,
      draftTitle: prevTitle,
      draftBlocks: prevBlocks,
      draftMeta: curMeta,
    } = draftStateRef.current;

    if (curPage) {
      const res = recordChange(
        curPage.id,
        { title: prevTitle, blocks: prevBlocks },
        { title: nextTitle, blocks: prevBlocks }
      );
      draftStateRef.current = {
        ...draftStateRef.current,
        draftTitle: nextTitle,
      };
      setDraftTitle(nextTitle);
      updatePageBlocks(curPage.id, nextTitle, prevBlocks, curMeta);

      if (res.largeTextDeletion) {
        showToast(
          {
            message: 'Contenido eliminado',
            actionLabel: 'Deshacer',
            onAction: () => historyActionsRef.current.undo(),
            variant: 'undo',
          },
          5000
        );
      }
    } else {
      setDraftTitle(nextTitle);
    }
  };

  const handleBlocksChange = (nextBlocks: NoteBlock[]) => {
    const {
      activePage: curPage,
      draftTitle: prevTitle,
      draftBlocks: prevBlocks,
      draftMeta: curMeta,
    } = draftStateRef.current;

    if (curPage) {
      const res = recordChange(
        curPage.id,
        { title: prevTitle, blocks: prevBlocks },
        { title: prevTitle, blocks: nextBlocks }
      );
      draftStateRef.current = {
        ...draftStateRef.current,
        draftBlocks: nextBlocks,
      };
      setDraftBlocks(nextBlocks);
      updatePageBlocks(curPage.id, prevTitle, nextBlocks, curMeta);

      if (res.deletedBlock) {
        showToast(
          {
            message: 'Bloque eliminado',
            actionLabel: 'Deshacer',
            onAction: () => historyActionsRef.current.undo(),
            variant: 'undo',
          },
          5000
        );
      } else if (res.largeTextDeletion) {
        showToast(
          {
            message: 'Contenido eliminado',
            actionLabel: 'Deshacer',
            onAction: () => historyActionsRef.current.undo(),
            variant: 'undo',
          },
          5000
        );
      }
    } else {
      setDraftBlocks(nextBlocks);
    }
  };

  const patchActiveMeta = (metaPatch: Partial<NotePageMeta>) => {
    if (!activePage) return;
    const nextMeta = { ...draftMeta, ...metaPatch };
    setDraftMeta(nextMeta);
    draftStateRef.current = { ...draftStateRef.current, draftMeta: nextMeta };
    updatePageMeta(activePage.id, metaPatch);
  };

  const handleChangeCover = (
    cover: NotePageCover | null,
    targetPageId?: string | null
  ) => {
    const resolvedId = targetPageId ?? activePage?.id;
    if (!resolvedId) return;
    if (activePage && resolvedId === activePage.id) {
      const nextMeta = { ...draftMeta, cover };
      setDraftMeta(nextMeta);
      draftStateRef.current = { ...draftStateRef.current, draftMeta: nextMeta };
    }
    updatePageMeta(resolvedId, { cover });
    // Sincroniza de inmediato con Cloudflare D1 para que la portada aparezca en todos los dispositivos
    void syncWithCloudflareD1();
  };

  const handleChangeProperties = (properties: NotePageProperty[]) => {
    patchActiveMeta({ properties });
  };

  const handleSelectIconStyle = (iconStyle: NotePageIconStyle) => {
    if (!activePage) return;
    const nextMeta = { ...draftMeta, iconStyle };
    setDraftMeta(nextMeta);
    draftStateRef.current = { ...draftStateRef.current, draftMeta: nextMeta };
    updatePageIconStyle(activePage.id, iconStyle);
  };

  const handleEnablePinLock = () => {
    if (!activePage) return;
    setPagePinLocked(activePage.id, true);
    setUnlockedPageId(null);
    showToast({ message: 'Nota protegida con PIN de 4 dígitos', variant: 'pin' }, 2800);
  };

  const handleLockActivePageNow = () => {
    if (!activePage) return;
    setUnlockedPageId(null);
    showToast({ message: 'Nota bloqueada con PIN', variant: 'pin' }, 2200);
  };

  const handleUnlockActivePage = () => {
    if (!activePage) return;
    setUnlockedPageId(activePage.id);
    showToast({ message: 'Nota desbloqueada', variant: 'pin' }, 2000);
  };

  const handleConfirmRemovePin = () => {
    if (!activePage) return;
    setPagePinLocked(activePage.id, false);
    setUnlockedPageId(null);
    showToast({ message: 'PIN desactivado en esta nota', variant: 'pin' }, 2600);
  };

  const handleDeleteActivePage = () => {
    if (!activePage) return;
    const deletedId = activePage.id;
    deletePage(deletedId);
    showToast(
      {
        message: 'Documento movido a la papelera',
        actionLabel: 'Deshacer',
        onAction: () => {
          restorePage(deletedId);
          if (toastTimeoutRef.current) {
            clearTimeout(toastTimeoutRef.current);
            toastTimeoutRef.current = null;
          }
          setToastState(null);
        },
        variant: 'undo',
      },
      5000
    );
  };

  const handlePromoteBlock = (block: NoteBlock) => {
    if (!activePage) return;
    const task = promoteBlockToTask(activePage, block);
    if (task) {
      showToast({
        message: `Enviada a Hoy: "${task.title}"`,
        actionLabel: 'Ver en Hoy →',
        onAction: () => router.push('/(tabs)/reminders'),
        variant: 'task',
      });
    }
  };

  const handleCreateRootPage = (customTitle?: string) => {
    const cleanTitle = customTitle?.trim() ?? '';
    const initialBlocks = [createBlock('paragraph', { text: '' })];
    const created = createPage({
      title: cleanTitle,
      icon: 'FileText',
      blocks: initialBlocks,
      tags: ['Workspace'],
      isPinned: false,
    });
    setDraftTitle(normalizeEditableNoteTitle(created.title));
    setDraftBlocks(initialBlocks);
    setDraftMeta({});
    setMobileDrawerOpen(false);
  };

  const handleCreateSubpage = (parentId: string, customTitle = '') => {
    const created = createSubpage(parentId, customTitle);
    const doc = loadDocumentForPage(created);
    setDraftTitle(normalizeEditableNoteTitle(created.title));
    setDraftBlocks(doc.blocks);
    setDraftMeta(doc.meta);
    setMobileDrawerOpen(false);
    return created;
  };

  const handleCreateNoteForEvent = (ev: NotesUpcomingEventItem) => {
    const created = createPage({
      title: ev.title,
      icon: ev.kind === 'university_eval' ? 'GraduationCap' : 'Calendar',
      meta: {
        iconStyle: {
          kind: 'vector',
          value: ev.kind === 'university_eval' ? 'GraduationCap' : 'Calendar',
          color: ev.accentColor,
        },
        properties: [
          { ...createPageProperty('date', 'Fecha'), value: ev.dateKey },
          { ...createPageProperty('status', 'Estado'), value: 'En curso' },
        ],
      },
      blocks: [
        createBlock('callout', {
          tone: 'info',
          text: `${ev.subtitle} · ${ev.rawDateLabel} (${ev.timeLabel})`,
        }),
        createBlock('h2', { text: 'Apuntes & Preparación' }),
        createBlock('checklist', { text: 'Revisar material y objetivos clave' }),
        createBlock('paragraph', { text: '' }),
      ],
      tags: [ev.kind === 'university_eval' ? 'Universidad' : 'Agenda'],
    });
    const doc = loadDocumentForPage(created);
    setDraftTitle(normalizeEditableNoteTitle(created.title));
    setDraftBlocks(doc.blocks);
    setDraftMeta(doc.meta);
    setMobileDrawerOpen(false);
  };

  const handleCreateSubpageInline = (title: string) => {
    if (!activePage) return null;
    return createSubpageRecord(activePage.id, title);
  };

  const handleOpenOrCreateDatabaseRowPage = (
    row: DatabaseRow,
    onAttachPageId: (pageId: string) => void
  ) => {
    if (row.pageId && pages.some((p) => p.id === row.pageId)) {
      openPage(row.pageId);
      return;
    }
    const created = createSubpageRecord(
      activePage?.id ?? null,
      row.title.trim() || 'Elemento',
      {
        iconStyle: {
          kind: 'vector',
          value: row.icon || 'FileText',
          color: '#EA580C',
        },
      }
    );
    // Adjunta el ID primero en la base de datos del padre antes de navegar a la nueva página
    onAttachPageId(created.id);
    openPage(created.id);
  };

  const handleSelectTemplate = (templateId: NoteTemplateId) => {
    const created = createFromTemplate(templateId, null);
    const doc = loadDocumentForPage(created);
    setDraftTitle(normalizeEditableNoteTitle(created.title));
    setDraftBlocks(doc.blocks);
    setDraftMeta(doc.meta);
    setMobileDrawerOpen(false);
  };

  const handleCopyFullMarkdown = async () => {
    if (!activePage) return;
    const exportTitle = draftTitle.trim() || getNoteDisplayTitle(activePage);
    const exportText = `# ${exportTitle}\n\n${draftMarkdown}`;
    const ok = await copyTextToClipboard(exportText);
    if (ok) {
      setCopiedMarkdown(true);
      setTimeout(() => setCopiedMarkdown(false), 1600);
    }
  };

  const activeIconStyle = activePage
    ? draftMeta.iconStyle ?? resolveEffectivePageIconStyle(activePage)
    : { kind: 'vector' as const, value: 'FileText' };
  const showDesktopSidebar = isDesktop && sidebarOpenDesktop && !focusMode;
  const showSubpagesFooter = draftMeta.showSubpagesFooter !== false;
  const hasCover = Boolean(draftMeta.cover);

  return (
    <PlatformSafeAreaView
      style={[
        styles.safeArea,
        { backgroundColor: theme.canvas },
        webScreenSafeAreaStyle,
      ]}
      edges={WEB_TAB_SAFE_EDGES}
    >
      <View style={styles.workspaceRoot}>
        {/* Toast discreto */}
        {toastState ? (
          <View
            style={[
              styles.toastBanner,
              {
                backgroundColor: theme.accentPrimarySoft,
                borderColor: theme.accentPrimaryBorder,
              },
            ]}
          >
            {toastState.variant === 'undo' ? (
              <Undo size={14} color={theme.accentPrimaryLink} strokeWidth={2} />
            ) : toastState.variant === 'pin' ? (
              <Lock size={14} color={theme.accentPrimaryLink} />
            ) : (
              <ListCheck size={14} color={theme.accentPrimaryLink} />
            )}
            <Text
              style={[styles.toastText, { color: theme.accentPrimaryLink }]}
              numberOfLines={1}
            >
              {toastState.message}
            </Text>
            {toastState.actionLabel && toastState.onAction ? (
              <Pressable
                onPress={toastState.onAction}
                style={[
                  styles.toastActionBtn,
                  {
                    backgroundColor: theme.card,
                    borderColor: theme.accentPrimaryBorder,
                  },
                ]}
              >
                <Text
                  style={[styles.toastLink, { color: theme.accentPrimaryLink }]}
                >
                  {toastState.actionLabel}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {/* Layout principal estilo Notion: Sidebar limpio + Lienzo amplio */}
        <View style={styles.splitStage}>
          {showDesktopSidebar ? (
            <View style={styles.sidebarColumn}>
              <NotionSidebar
                pages={pages}
                recentPages={recentPages}
                pinnedPages={pinnedPages}
                tree={tree}
                upcomingEvents={upcomingEvents}
                activeView={activeView}
                activePageId={activePage?.id ?? null}
                deletedCount={deletedPages.length}
                onSelectView={(v) => setActiveView(v)}
                onSelectPage={(id) => openPage(id)}
                onCreatePage={() => handleCreateRootPage()}
                onCreateSubpage={(pid) => handleCreateSubpage(pid)}
                onOpenSpotlight={() => setSpotlightOpen(true)}
                onOpenTemplates={() => setTemplatesOpen(true)}
                onOpenTrash={() => setTrashModalOpen(true)}
              />
            </View>
          ) : null}

          {/* Área de Contenido Principal */}
          <View
            style={[
              styles.mainPane,
              {
                backgroundColor: canvasSurface,
                borderColor: subtleBorder,
              },
              !isDesktop && styles.mainPaneMobile,
            ]}
          >
            {/* Barra superior ultra-slim estilo Notion */}
            <View
              style={[
                styles.slimTopBar,
                { borderBottomColor: subtleBorder },
              ]}
            >
              <View style={styles.slimTopLeft}>
                <Pressable
                  onPress={() =>
                    isDesktop
                      ? focusMode
                        ? setFocusMode(false)
                        : setSidebarOpenDesktop((prev) => !prev)
                      : setMobileDrawerOpen(true)
                  }
                  accessibilityLabel="Alternar menú lateral"
                  style={({ pressed }) => [
                    styles.slimIconBtn,
                    pressed && { backgroundColor: theme.hoverBg },
                  ]}
                >
                  <PanelLeft
                    size={16}
                    color={
                      showDesktopSidebar
                        ? theme.textPrimary
                        : theme.textSecondary
                    }
                  />
                </Pressable>

                {activeView === 'page' && activePage ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.breadcrumbTrail}
                  >
                    <Pressable
                      onPress={() => setActiveView('home')}
                      style={({ pressed }) => [
                        styles.breadcrumbItem,
                        pressed && { backgroundColor: theme.hoverBg },
                      ]}
                    >
                      <Home size={13} color={theme.textMuted} />
                      {isDesktop ? (
                        <Text
                          style={[
                            styles.breadcrumbText,
                            { color: theme.textMuted },
                          ]}
                        >
                          Inicio
                        </Text>
                      ) : null}
                    </Pressable>

                    {breadcrumbs.map((crumb, idx) => {
                      const isLast = idx === breadcrumbs.length - 1;
                      return (
                        <React.Fragment key={crumb.id}>
                          <ChevronRight
                            size={11}
                            color={theme.textMuted}
                            strokeWidth={2}
                          />
                          <Pressable
                            onPress={() => openPage(crumb.id)}
                            style={({ pressed }) => [
                              styles.breadcrumbItem,
                              pressed && { backgroundColor: theme.hoverBg },
                            ]}
                          >
                            <NotePageIcon
                              page={crumb}
                              size={13}
                              defaultColor={
                                isLast
                                  ? theme.textPrimary
                                  : theme.textSecondary
                              }
                            />
                            <Text
                              style={[
                                styles.breadcrumbText,
                                {
                                  color: isLast
                                    ? theme.textPrimary
                                    : theme.textSecondary,
                                  fontFamily: isLast
                                    ? fontFamilies.bodySemiBold
                                    : fontFamilies.bodyRegular,
                                },
                              ]}
                              numberOfLines={1}
                            >
                              {getNoteDisplayTitle(crumb)}
                            </Text>
                          </Pressable>
                        </React.Fragment>
                      );
                    })}
                  </ScrollView>
                ) : (
                  <Text
                    style={[styles.viewHeaderTitle, { color: theme.textPrimary }]}
                    numberOfLines={1}
                  >
                    {activeView === 'home'
                      ? 'Inicio'
                      : activeView === 'library'
                        ? 'Biblioteca'
                        : 'Próximos eventos'}
                  </Text>
                )}
              </View>

              {/* Controles derechos ultra-limpios */}
              <View style={styles.slimTopRight}>
                {activeView === 'page' && activePage && !isActivePageLocked ? (
                  <>
                    {canUndo ? (
                      <Pressable
                        onPress={handleUndo}
                        accessibilityLabel="Deshacer"
                        style={({ pressed }) => [
                          styles.slimIconBtn,
                          pressed && { backgroundColor: theme.hoverBg },
                        ]}
                      >
                        <Undo size={15} color={theme.textSecondary} strokeWidth={2} />
                      </Pressable>
                    ) : null}

                    {canRedo ? (
                      <Pressable
                        onPress={handleRedo}
                        accessibilityLabel="Rehacer"
                        style={({ pressed }) => [
                          styles.slimIconBtn,
                          pressed && { backgroundColor: theme.hoverBg },
                        ]}
                      >
                        <Redo size={15} color={theme.textSecondary} strokeWidth={2} />
                      </Pressable>
                    ) : null}

                    <Pressable
                      onPress={() => togglePinPage(activePage.id)}
                      accessibilityLabel={
                        activePage.isPinned
                          ? 'Quitar de Favoritos'
                          : 'Añadir a Favoritos'
                      }
                      style={({ pressed }) => [
                        styles.slimIconBtn,
                        pressed && { backgroundColor: theme.hoverBg },
                      ]}
                    >
                      <Star
                        size={16}
                        color={
                          activePage.isPinned ? '#F59E0B' : theme.textMuted
                        }
                      />
                    </Pressable>

                    {focusMode ? (
                      <Pressable
                        onPress={() => setFocusMode(false)}
                        accessibilityLabel="Salir de modo enfoque"
                        style={({ pressed }) => [
                          styles.slimIconBtn,
                          pressed && { backgroundColor: theme.hoverBg },
                        ]}
                      >
                        <Minimize2
                          size={15}
                          color={theme.accentPrimaryLink}
                          strokeWidth={2}
                        />
                      </Pressable>
                    ) : null}

                    <Pressable
                      onPress={() => setPageMenuOpen(true)}
                      accessibilityLabel="Opciones de página"
                      style={({ pressed }) => [
                        styles.slimDotsBtn,
                        pressed && { backgroundColor: theme.hoverBg },
                      ]}
                    >
                      <Text
                        style={[
                          styles.slimDotsText,
                          { color: theme.textSecondary },
                        ]}
                      >
                        •••
                      </Text>
                    </Pressable>
                  </>
                ) : (
                  <>
                    <Pressable
                      onPress={() => setSpotlightOpen(true)}
                      accessibilityLabel="Buscar notas"
                      style={({ pressed }) => [
                        styles.slimIconBtn,
                        pressed && { backgroundColor: theme.hoverBg },
                      ]}
                    >
                      <Search size={15} color={theme.textSecondary} strokeWidth={2} />
                    </Pressable>
                    <Pressable
                      onPress={() => handleCreateRootPage()}
                      accessibilityLabel="Nueva página"
                      style={[
                        styles.slimNewBtn,
                        { backgroundColor: theme.accentPrimary },
                      ]}
                    >
                      <Plus size={13} color="#FFFFFF" strokeWidth={2.4} />
                      <Text style={styles.slimNewBtnText}>Nueva</Text>
                    </Pressable>
                  </>
                )}
              </View>
            </View>

            {/* Contenido desplazable de la vista activa */}
            <ScrollView
              style={[styles.canvasScroll, webVerticalScrollStyle]}
              contentContainerStyle={[
                styles.canvasContent,
                !isDesktop && webMobileDockScrollPaddingStyle,
              ]}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {activeView === 'home' ? (
                <NoteHomeView
                  userName={session?.user?.name}
                  recentPages={recentPages}
                  pinnedPages={pinnedPages}
                  upcomingEvents={upcomingEvents}
                  onSelectPage={(id) => openPage(id)}
                  onCreatePage={() => handleCreateRootPage()}
                  onSelectTemplate={handleSelectTemplate}
                  onOpenLibrary={() => setActiveView('library')}
                  onOpenAgenda={() => setActiveView('agenda')}
                  onOpenCalendarTab={() => router.push('/(tabs)/calendar')}
                />
              ) : activeView === 'library' ? (
                <NoteLibraryView
                  pages={pages}
                  recentPages={recentPages}
                  onSelectPage={(id) => openPage(id)}
                  onCreatePage={() => handleCreateRootPage()}
                  onTogglePinPage={togglePinPage}
                  onSelectTemplate={handleSelectTemplate}
                />
              ) : activeView === 'agenda' ? (
                <NoteAgendaView
                  upcomingEvents={upcomingEvents}
                  onCreateNoteForEvent={handleCreateNoteForEvent}
                  onOpenCalendarTab={() => router.push('/(tabs)/calendar')}
                  onOpenRemindersTab={() => router.push('/(tabs)/reminders')}
                />
              ) : activePage ? (
                <View style={styles.pageDocumentRoot}>
                  {/* Portada de página estilo Notion */}
                  {!isActivePageLocked ? (
                    <NoteCoverHeader
                      pageId={activePage.id}
                      cover={draftMeta.cover}
                      compact={!isDesktop}
                      onChangeCover={handleChangeCover}
                      pickerOpen={coverPickerOpen}
                      onOpenPicker={() => setCoverPickerOpen(true)}
                      onClosePicker={() => setCoverPickerOpen(false)}
                    />
                  ) : null}

                  <View
                    style={[
                      styles.pageInnerColumn,
                      {
                        maxWidth: draftMeta.fullWidth ? 1140 : 780,
                      },
                    ]}
                  >
                    {isActivePageLocked ? (
                      <NotePinLockView
                        pageId={activePage.id}
                        title={getNoteDisplayTitle(activePage)}
                        iconName={activePage.icon}
                        keyboardActive={!anyModalOpen}
                        onUnlock={handleUnlockActivePage}
                      />
                    ) : (
                      <>
                        {/* Controles sutiles sobre el título (estilo Notion: Añadir portada / ícono / propiedad) */}
                        <View
                          style={[
                            styles.notionPageControls,
                            hasCover && styles.notionPageControlsWithCover,
                          ]}
                        >
                          <Pressable
                            onPress={() => setIconPickerOpen(true)}
                            accessibilityLabel="Cambiar ícono de página"
                            style={[
                              styles.heroIconWrap,
                              hasCover && {
                                backgroundColor: canvasSurface,
                                borderColor: subtleBorder,
                                borderWidth: 1,
                              },
                            ]}
                          >
                            <NotePageIcon
                              iconStyle={activeIconStyle}
                              size={hasCover ? 38 : 34}
                              defaultColor={theme.accentPrimaryLink}
                              rounded={10}
                            />
                          </Pressable>

                          <View style={styles.subtleMetaActions}>
                            {!hasCover ? (
                              <Pressable
                                onPress={() => setCoverPickerOpen(true)}
                                style={({ pressed }) => [
                                  styles.subtleMetaBtn,
                                  pressed && { backgroundColor: theme.hoverBg },
                                ]}
                              >
                                <Palette size={12} color={theme.textMuted} />
                                <Text
                                  style={[
                                    styles.subtleMetaBtnText,
                                    { color: theme.textMuted },
                                  ]}
                                >
                                  Añadir portada
                                </Text>
                              </Pressable>
                            ) : null}

                            <Pressable
                              onPress={() =>
                                handleChangeProperties([
                                  ...(draftMeta.properties ?? []),
                                  createPageProperty('status'),
                                ])
                              }
                              style={({ pressed }) => [
                                styles.subtleMetaBtn,
                                pressed && { backgroundColor: theme.hoverBg },
                              ]}
                            >
                              <Plus size={12} color={theme.textMuted} strokeWidth={2} />
                              <Text
                                style={[
                                  styles.subtleMetaBtnText,
                                  { color: theme.textMuted },
                                ]}
                              >
                                Propiedad
                              </Text>
                            </Pressable>

                            {isDesktop ? (
                              <Pressable
                                onPress={() =>
                                  patchActiveMeta({
                                    fullWidth: !draftMeta.fullWidth,
                                  })
                                }
                                style={({ pressed }) => [
                                  styles.subtleMetaBtn,
                                  pressed && { backgroundColor: theme.hoverBg },
                                ]}
                              >
                                <Maximize2
                                  size={11}
                                  color={theme.textMuted}
                                  strokeWidth={2}
                                />
                                <Text
                                  style={[
                                    styles.subtleMetaBtnText,
                                    { color: theme.textMuted },
                                  ]}
                                >
                                  {draftMeta.fullWidth
                                    ? 'Ancho normal'
                                    : 'Ancho completo'}
                                </Text>
                              </Pressable>
                            ) : null}
                          </View>
                        </View>

                        {/* Título grande estilo Notion */}
                        <TextInput
                          ref={titleInputRef}
                          value={draftTitle}
                          onChangeText={handleTitleChange}
                          placeholder={
                            activePage.parentId
                              ? 'Nueva Subpágina'
                              : 'Sin título'
                          }
                          placeholderTextColor={notePlaceholderColor}
                          style={[
                            styles.pageTitleInput,
                            { color: headingContrastColor },
                          ]}
                        />

                        {/* Propiedades dinámicas de la página */}
                        <NotePropertiesPanel
                          properties={draftMeta.properties ?? []}
                          onChangeProperties={handleChangeProperties}
                        />

                        {/* Línea discreta de estado */}
                        <View style={styles.metricsStrip}>
                          <View style={styles.metricsLeftGroup}>
                            <Sparkles size={11} color={theme.textMuted} />
                            <Text
                              style={[
                                styles.metricsText,
                                { color: theme.textMuted },
                              ]}
                            >
                              Guardado
                            </Text>
                            <Text style={{ color: theme.textMuted }}>·</Text>
                            <Hash
                              size={10}
                              color={theme.textMuted}
                              strokeWidth={2}
                            />
                            <Text
                              style={[
                                styles.metricsText,
                                { color: theme.textMuted },
                              ]}
                            >
                              {metrics.wordCount} palabras
                              {metrics.readingMinutes > 0
                                ? ` · ${metrics.readingMinutes} min`
                                : ''}
                            </Text>

                            {checklistStats.total > 0 ? (
                              <View
                                style={[
                                  styles.miniBadge,
                                  {
                                    backgroundColor: theme.pillBg,
                                    borderColor: subtleBorder,
                                  },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.miniBadgeText,
                                    { color: theme.textSecondary },
                                  ]}
                                >
                                  ✓ {checklistStats.done}/{checklistStats.total}
                                </Text>
                              </View>
                            ) : null}

                            {isActivePagePinProtected ? (
                              <Pressable
                                onPress={() => setRemovePinModalOpen(true)}
                                style={[
                                  styles.miniBadge,
                                  {
                                    backgroundColor: theme.accentPrimarySoft,
                                    borderColor: theme.accentPrimaryBorder,
                                  },
                                ]}
                              >
                                <Unlock
                                  size={10}
                                  color={theme.accentPrimaryLink}
                                />
                                <Text
                                  style={[
                                    styles.miniBadgeText,
                                    { color: theme.accentPrimaryLink },
                                  ]}
                                >
                                  PIN activo
                                </Text>
                              </Pressable>
                            ) : null}
                          </View>
                        </View>

                        {/* Editor por bloques estilo Notion + Bases de datos + Bloques Vivos */}
                        <NoteBlockEditor
                          blocks={draftBlocks}
                          linkedTasksByBlockId={linkedTasksByBlockId}
                          headingColor={headingContrastColor}
                          allPages={pages}
                          currentPageId={activePage.id}
                          userId={activeUserId}
                          onChangeBlocks={handleBlocksChange}
                          onPromoteBlockToTask={handlePromoteBlock}
                          onOpenLinkedTask={() =>
                            router.push('/(tabs)/reminders')
                          }
                          onNavigateToPage={(pid) => openPage(pid)}
                          onCreateSubpageInline={handleCreateSubpageInline}
                          onOpenOrCreateDatabaseRowPage={
                            handleOpenOrCreateDatabaseRowPage
                          }
                          onOpenModuleRoute={(route) => router.push(route)}
                        />

                        {/* Subpáginas anidadas opcionales al pie */}
                        {showSubpagesFooter && activeSubpages.length > 0 ? (
                          <View
                            style={[
                              styles.subpagesSection,
                              { borderTopColor: subtleBorder },
                            ]}
                          >
                            <View style={styles.subpagesHeader}>
                              <Text
                                style={[
                                  styles.subpagesTitle,
                                  { color: theme.textMuted },
                                ]}
                              >
                                SUBPÁGINAS ({activeSubpages.length})
                              </Text>
                              <Pressable
                                onPress={() =>
                                  handleCreateSubpage(activePage.id)
                                }
                                style={styles.addSubpageLink}
                              >
                                <Plus
                                  size={12}
                                  color={theme.accentPrimaryLink}
                                  strokeWidth={2.2}
                                />
                                <Text
                                  style={[
                                    styles.addSubpageText,
                                    { color: theme.accentPrimaryLink },
                                  ]}
                                >
                                  Nueva subpágina
                                </Text>
                              </Pressable>
                            </View>

                            <View style={styles.subpagesGrid}>
                              {activeSubpages.map((child) => {
                                const nestedCount = getDirectChildren(
                                  pages,
                                  child.id
                                ).length;
                                const childLocked = isNotePinLocked(child);
                                const snippet = childLocked
                                  ? 'Nota protegida con PIN'
                                  : getNotePreviewText(child);
                                const childHasTitle = hasCustomNoteTitle(child);

                                return (
                                  <Pressable
                                    key={child.id}
                                    onPress={() => openPage(child.id)}
                                    style={({ pressed }) => [
                                      styles.subpageCard,
                                      {
                                        width: isDesktop ? '48.6%' : '100%',
                                        backgroundColor: isDark
                                          ? '#14171E'
                                          : '#F9F9F8',
                                        borderColor: subtleBorder,
                                        opacity: pressed ? 0.85 : 1,
                                      },
                                    ]}
                                  >
                                    <NotePageIcon
                                      page={child}
                                      size={18}
                                      defaultColor={theme.textPrimary}
                                    />
                                    <View style={styles.subpageBody}>
                                      <View style={styles.subpageTitleRow}>
                                        <Text
                                          style={[
                                            styles.subpageCardTitle,
                                            {
                                              color: childHasTitle
                                                ? theme.textPrimary
                                                : theme.textMuted,
                                            },
                                          ]}
                                          numberOfLines={1}
                                        >
                                          {getNoteDisplayTitle(child)}
                                        </Text>
                                        {childLocked ? (
                                          <Lock
                                            size={11}
                                            color={theme.textMuted}
                                          />
                                        ) : null}
                                      </View>
                                      <Text
                                        style={[
                                          styles.subpageCardMeta,
                                          { color: theme.textMuted },
                                        ]}
                                        numberOfLines={1}
                                      >
                                        {nestedCount > 0
                                          ? `${nestedCount} subpágina${nestedCount === 1 ? '' : 's'} · `
                                          : ''}
                                        {snippet || 'Sin contenido aún'}
                                      </Text>
                                    </View>
                                    <ChevronRight
                                      size={13}
                                      color={theme.textMuted}
                                      strokeWidth={2}
                                    />
                                  </Pressable>
                                );
                              })}
                            </View>
                          </View>
                        ) : null}
                      </>
                    )}
                  </View>
                </View>
              ) : (
                <View style={styles.emptyWorkspace}>
                  <Sparkles size={28} color={theme.accentPrimaryLink} />
                  <Text
                    style={[styles.emptyTitle, { color: theme.textPrimary }]}
                  >
                    Tu Workspace está listo
                  </Text>
                  <Text style={[styles.emptySub, { color: theme.textMuted }]}>
                    Crea una página nueva o elige una plantilla estilo Notion.
                  </Text>
                  <View style={styles.emptyActions}>
                    <Pressable
                      onPress={() => handleCreateRootPage()}
                      style={[
                        styles.emptyPrimaryBtn,
                        { backgroundColor: theme.accentPrimary },
                      ]}
                    >
                      <Plus size={15} color="#FFFFFF" strokeWidth={2.2} />
                      <Text style={styles.emptyPrimaryText}>Nueva página</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setTemplatesOpen(true)}
                      style={[
                        styles.emptySecondaryBtn,
                        {
                          backgroundColor: theme.cardElevated,
                          borderColor: subtleBorder,
                        },
                      ]}
                    >
                      <Sparkles size={14} color={theme.accentPrimaryLink} />
                      <Text
                        style={[
                          styles.emptySecondaryText,
                          { color: theme.textPrimary },
                        ]}
                      >
                        Plantillas
                      </Text>
                    </Pressable>
                  </View>
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      </View>

      {/* Drawer Móvil del Sidebar Notion */}
      <Modal
        visible={mobileDrawerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMobileDrawerOpen(false)}
      >
        <Pressable
          style={styles.drawerBackdrop}
          onPress={() => setMobileDrawerOpen(false)}
        >
          <Pressable
            style={[
              styles.drawerPanel,
              {
                backgroundColor: theme.canvas,
                borderRightColor: subtleBorder,
              },
              Platform.OS === 'web'
                ? webOnlyStyle({
                    paddingTop: 'max(14px, env(safe-area-inset-top, 0px))',
                    paddingBottom:
                      'max(14px, env(safe-area-inset-bottom, 0px))',
                    paddingLeft: 'max(10px, env(safe-area-inset-left, 0px))',
                  })
                : undefined,
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.drawerTopBar}>
              <Text style={[styles.drawerTitle, { color: theme.textPrimary }]}>
                Organiza · Notas
              </Text>
              <Pressable
                onPress={() => setMobileDrawerOpen(false)}
                hitSlop={8}
              >
                <X size={18} color={theme.textSecondary} strokeWidth={2} />
              </Pressable>
            </View>
            <NotionSidebar
              pages={pages}
              recentPages={recentPages}
              pinnedPages={pinnedPages}
              tree={tree}
              upcomingEvents={upcomingEvents}
              activeView={activeView}
              activePageId={activePage?.id ?? null}
              deletedCount={deletedPages.length}
              onSelectView={(v) => {
                setActiveView(v);
                setMobileDrawerOpen(false);
              }}
              onSelectPage={(id) => {
                openPage(id);
                setMobileDrawerOpen(false);
              }}
              onCreatePage={() => handleCreateRootPage()}
              onCreateSubpage={(pid) => handleCreateSubpage(pid)}
              onOpenSpotlight={() => {
                setMobileDrawerOpen(false);
                setSpotlightOpen(true);
              }}
              onOpenTemplates={() => {
                setMobileDrawerOpen(false);
                setTemplatesOpen(true);
              }}
              onOpenTrash={() => {
                setMobileDrawerOpen(false);
                setTrashModalOpen(true);
              }}
              compactHeader
            />
          </Pressable>
        </Pressable>
      </Modal>

      {/* Modales del Workspace */}
      <NoteSpotlightModal
        visible={spotlightOpen}
        allPages={pages}
        searchPages={searchPages}
        onSelectPage={(id) => openPage(id)}
        onCreateFromQuery={(title) => handleCreateRootPage(title)}
        onClose={() => setSpotlightOpen(false)}
      />

      <NoteTemplatesModal
        visible={templatesOpen}
        onSelectTemplate={handleSelectTemplate}
        onClose={() => setTemplatesOpen(false)}
      />

      <NoteIconPickerModal
        visible={iconPickerOpen}
        currentIcon={activePage?.icon ?? 'FileText'}
        currentIconStyle={activeIconStyle}
        onSelectIcon={(iconName) => {
          if (activePage) {
            updatePage(activePage.id, { icon: iconName });
          }
        }}
        onSelectIconStyle={handleSelectIconStyle}
        onClose={() => setIconPickerOpen(false)}
      />

      <NotePageMenuModal
        visible={pageMenuOpen}
        page={activePage}
        fullWidth={Boolean(draftMeta.fullWidth)}
        focusMode={focusMode}
        hasCover={hasCover}
        isPinProtected={isActivePagePinProtected}
        showSubpagesFooter={showSubpagesFooter}
        copiedMarkdown={copiedMarkdown}
        onToggleFullWidth={() =>
          patchActiveMeta({ fullWidth: !draftMeta.fullWidth })
        }
        onToggleFocusMode={() => setFocusMode((prev) => !prev)}
        onOpenCoverPicker={() => setCoverPickerOpen(true)}
        onOpenIconPicker={() => setIconPickerOpen(true)}
        onTogglePinFavorite={() => activePage && togglePinPage(activePage.id)}
        onTogglePinLock={
          isActivePagePinProtected
            ? handleLockActivePageNow
            : handleEnablePinLock
        }
        onOpenRemovePin={() => setRemovePinModalOpen(true)}
        onCreateSubpage={() =>
          activePage && handleCreateSubpage(activePage.id)
        }
        onOpenMove={() => setMoveModalOpen(true)}
        onDuplicate={() => activePage && duplicatePage(activePage.id)}
        onCopyMarkdown={() => void handleCopyFullMarkdown()}
        onToggleSubpagesFooter={() =>
          patchActiveMeta({ showSubpagesFooter: !showSubpagesFooter })
        }
        onDelete={handleDeleteActivePage}
        onClose={() => setPageMenuOpen(false)}
      />

      <NoteMoveModal
        visible={moveModalOpen}
        page={activePage}
        allPages={pages}
        onMove={(newParentId) => {
          if (activePage) movePage(activePage.id, newParentId);
        }}
        onClose={() => setMoveModalOpen(false)}
      />

      <NoteTrashModal
        visible={trashModalOpen}
        deletedPages={deletedPages}
        onRestore={(id) => {
          restorePage(id);
          setTrashModalOpen(false);
        }}
        onClose={() => setTrashModalOpen(false)}
      />

      <NotePinModal
        visible={removePinModalOpen}
        title="Quitar protección por PIN"
        subtitle="Ingresa el PIN de 4 dígitos para desactivar el bloqueo en esta nota."
        onVerified={handleConfirmRemovePin}
        onClose={() => setRemovePinModalOpen(false)}
      />
    </PlatformSafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  workspaceRoot: {
    flex: 1,
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xs,
    gap: 8,
  },
  toastBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  toastText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
  },
  toastActionBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  toastLink: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  splitStage: {
    flex: 1,
    flexDirection: 'row',
    gap: 10,
    minHeight: 0,
  },
  sidebarColumn: {
    width: 266,
    flexShrink: 0,
  },
  mainPane: {
    flex: 1,
    minWidth: 0,
    borderRadius: radii.xl,
    borderWidth: 1,
    overflow: 'hidden',
  },
  mainPaneMobile: {
    borderRadius: 16,
  },
  slimTopBar: {
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    gap: 8,
  },
  slimTopLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  slimTopRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  slimIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slimDotsBtn: {
    height: 32,
    paddingHorizontal: 9,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slimDotsText: {
    fontSize: 12,
    letterSpacing: 1.4,
    fontWeight: '700',
  },
  slimNewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.pill,
  },
  slimNewBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  viewHeaderTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  breadcrumbTrail: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingRight: 8,
  },
  breadcrumbItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 7,
    maxWidth: 180,
  },
  breadcrumbText: {
    fontSize: 12.5,
    flexShrink: 1,
  },
  canvasScroll: {
    flex: 1,
  },
  canvasContent: {
    flexGrow: 1,
    paddingBottom: 96,
  },
  pageDocumentRoot: {
    width: '100%',
    flex: 1,
  },
  pageInnerColumn: {
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: Platform.OS === 'web' ? 28 : 18,
    paddingTop: 18,
    paddingBottom: 40,
    gap: 12,
  },
  notionPageControls: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
  },
  notionPageControlsWithCover: {
    marginTop: -46,
  },
  heroIconWrap: {
    width: 60,
    height: 60,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subtleMetaActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 4,
  },
  subtleMetaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4.5,
    borderRadius: 7,
  },
  subtleMetaBtnText: {
    fontSize: 12,
    fontWeight: '500',
  },
  pageTitleInput: {
    fontSize: 34,
    lineHeight: 42,
    letterSpacing: -0.7,
    paddingVertical: 2,
    fontFamily: fontFamilies.displayBold,
  },
  metricsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 4,
  },
  metricsLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  metricsText: {
    fontSize: 11.5,
  },
  miniBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  miniBadgeText: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  subpagesSection: {
    marginTop: 22,
    paddingTop: 16,
    borderTopWidth: 1,
    gap: 10,
  },
  subpagesHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  subpagesTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  addSubpageLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  addSubpageText: {
    fontSize: 12,
    fontWeight: '600',
  },
  subpagesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  subpageCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 11,
    borderWidth: 1,
  },
  subpageBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  subpageTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  subpageCardTitle: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
  },
  subpageCardMeta: {
    fontSize: 11.5,
  },
  emptyWorkspace: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    gap: 10,
    minHeight: 380,
  },
  emptyTitle: {
    fontSize: 20,
    ...typography.heading2,
  },
  emptySub: {
    fontSize: 13,
    textAlign: 'center',
  },
  emptyActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  emptyPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: radii.pill,
  },
  emptyPrimaryText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  emptySecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  emptySecondaryText: {
    fontSize: 13,
    fontWeight: '600',
  },
  drawerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.50)',
    flexDirection: 'row',
  },
  drawerPanel: {
    width: '84%',
    maxWidth: 320,
    height: '100%',
    padding: 12,
    borderRightWidth: 1,
    gap: 8,
  },
  drawerTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  drawerTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
});
