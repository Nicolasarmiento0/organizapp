import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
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
import { Swipeable } from 'react-native-gesture-handler';
import type { NotePageRecord, TaskRecord } from '@organiza/shared/schema';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Calendar,
  Camera,
  Check,
  Checklist,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  CloudUpload,
  Code,
  Copy,
  DangerTriangle,
  Database,
  DocumentAdd,
  Gallery,
  GalleryAdd,
  GraduationCap,
  InfoCircle,
  LayoutGrid,
  Lightbulb,
  Link,
  ListCheck,
  Minus,
  Plus,
  Sparkles,
  Target,
  Trash2,
  X,
} from '../../components/icons';
import { radii, shadows, spacing, typography } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import {
  webModalBackdropSafeStyle,
  webVerticalScrollStyle,
} from '../../utils/webSafeArea';
import {
  pickAndCompressImage,
  uploadCompressedImageToR2,
} from '../../services/mediaUpload';
import { copyTextToClipboard } from '../../utils/clipboard';
import type { DatabaseRow } from './database/noteDatabaseTypes';
import { NoteDatabaseBlock } from './database/NoteDatabaseBlock';
import {
  computeChecklistProgress,
  createBlock,
  createBlockFromSlashCommand,
  detectLiveMarkdownShortcut,
  getHeadingRank,
  getHeadingSectionEndIndex,
  getNextCalloutTone,
  SLASH_BLOCK_COMMANDS,
  SLASH_COMMAND_CATEGORIES,
  type CalloutTone,
  type NoteBlock,
  type SlashBlockCommand,
} from './noteBlocks';
import { NOTE_BLOCK_COLORS, type NoteBlockColorId } from './noteDocument';
import { NoteImageGalleryBlock } from './NoteImageGalleryBlock';
import { NoteLiveWidgetBlock } from './NoteLiveWidgetBlock';
import { NotePageIcon } from './NotePageIcon';
import { NoteIconPickerModal } from './NotePageModals';
import { NotePageLinkBlock } from './NotePageLinkBlock';
import { NoteSimpleTableBlock } from './NoteSimpleTableBlock';
import { getNoteDisplayTitle } from './noteTree';

export interface NoteBlockEditorProps {
  blocks: NoteBlock[];
  linkedTasksByBlockId: Record<string, TaskRecord>;
  headingColor: string;
  allPages?: NotePageRecord[];
  currentPageId?: string | null;
  userId?: string;
  nested?: boolean;
  onChangeBlocks: (nextBlocks: NoteBlock[]) => void;
  onPromoteBlockToTask: (block: NoteBlock) => void;
  onOpenLinkedTask?: (task: TaskRecord) => void;
  onNavigateToPage?: (pageId: string) => void;
  onCreateSubpageInline?: (title: string) => NotePageRecord | null;
  onOpenOrCreateDatabaseRowPage?: (
    row: DatabaseRow,
    onAttachPageId: (pageId: string) => void
  ) => void;
  onOpenModuleRoute?: (
    route: '/(tabs)/calendar' | '/(tabs)/reminders' | '/(tabs)/habits'
  ) => void;
}

const CALLOUT_TONE_META: Record<
  CalloutTone,
  { label: string; icon: typeof Lightbulb }
> = {
  idea: { label: 'Idea', icon: Lightbulb },
  info: { label: 'Info', icon: InfoCircle },
  warning: { label: 'Alerta', icon: DangerTriangle },
  focus: { label: 'Enfoque', icon: Target },
};

const QUICK_ADD_COMMAND_IDS = [
  'paragraph',
  'h1',
  'h2',
  'checklist',
  'toggle',
  'columns_2',
  'table',
  'image',
  'gallery',
  'db_table',
  'live_uni_board',
  'live_events',
  'live_tasks',
  'page_link',
  'callout',
  'quote',
  'code',
  'divider',
] as const;

const IMAGE_WIDTH_STEPS: readonly (45 | 70 | 100)[] = [45, 70, 100];

const BLOCK_COLOR_ORDER: readonly NoteBlockColorId[] = [
  'default',
  'gray',
  'coral',
  'orange',
  'amber',
  'emerald',
  'blue',
  'purple',
];

const CODE_FONT = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
});

interface ScrollSnapshotItem {
  node: HTMLElement;
  top: number;
  left: number;
}

interface ScrollSnapshot {
  ancestors: ScrollSnapshotItem[];
  windowX: number;
  windowY: number;
}

const textareaMeasureCache = new WeakMap<
  HTMLTextAreaElement,
  { value: string; width: number; minHeight: number; height: number }
>();

function captureScrollSnapshots(root: HTMLElement | null): ScrollSnapshot {
  const ancestors: ScrollSnapshotItem[] = [];
  if (typeof window === 'undefined') {
    return { ancestors, windowX: 0, windowY: 0 };
  }

  let cur: HTMLElement | null = root;
  while (cur) {
    const style = window.getComputedStyle(cur);
    const isScrollable =
      /(auto|scroll|overlay)/.test(style.overflowY) ||
      /(auto|scroll|overlay)/.test(style.overflowX) ||
      cur.scrollTop > 0 ||
      cur.scrollLeft > 0;
    if (
      isScrollable &&
      (cur.scrollHeight > cur.clientHeight ||
        cur.scrollWidth > cur.clientWidth ||
        cur.scrollTop > 0 ||
        cur.scrollLeft > 0)
    ) {
      ancestors.push({
        node: cur,
        top: cur.scrollTop,
        left: cur.scrollLeft,
      });
    }
    cur = cur.parentElement;
  }

  return {
    ancestors,
    windowX: window.scrollX,
    windowY: window.scrollY,
  };
}

function restoreScrollSnapshots(snapshot: ScrollSnapshot) {
  if (typeof window === 'undefined') return;
  for (const item of snapshot.ancestors) {
    if (item.node.scrollTop !== item.top) {
      item.node.scrollTop = item.top;
    }
    if (item.node.scrollLeft !== item.left) {
      item.node.scrollLeft = item.left;
    }
  }
  if (window.scrollX !== snapshot.windowX || window.scrollY !== snapshot.windowY) {
    window.scrollTo(snapshot.windowX, snapshot.windowY);
  }
}

function syncWebTextareaHeightsBatch(
  rootNode: View | null,
  items: Array<{ node: TextInput | null; minHeight: number }>,
  force = false
) {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;

  const dirty: Array<{
    el: HTMLTextAreaElement;
    minHeight: number;
    cached?: { value: string; width: number; minHeight: number; height: number };
  }> = [];

  for (const item of items) {
    const el = item.node as unknown as HTMLTextAreaElement | null;
    if (!el || el.tagName !== 'TEXTAREA' || !el.style || !el.isConnected) {
      continue;
    }
    const width = el.clientWidth;
    const cached = textareaMeasureCache.get(el);
    const needsMeasure =
      force ||
      !cached ||
      cached.value !== el.value ||
      cached.width !== width ||
      cached.minHeight !== item.minHeight ||
      el.style.height !== `${cached.height}px`;
    if (needsMeasure) {
      dirty.push({ el, minHeight: item.minHeight, cached });
    }
  }

  if (dirty.length === 0) return;

  const snapshot = captureScrollSnapshots(rootNode as unknown as HTMLElement | null);

  for (const { el, minHeight, cached } of dirty) {
    el.style.overflow = 'hidden';
    let nextHeight: number;
    const canGrowFastPath =
      !force &&
      cached &&
      cached.width === el.clientWidth &&
      cached.minHeight === minHeight &&
      el.value.length >= cached.value.length &&
      el.scrollHeight > el.clientHeight;

    if (canGrowFastPath) {
      nextHeight = Math.max(el.scrollHeight, minHeight);
      el.style.height = `${nextHeight}px`;
    } else {
      el.style.height = '0px';
      nextHeight = Math.max(el.scrollHeight, minHeight);
      el.style.height = `${nextHeight}px`;
    }

    if (el.scrollTop !== 0) {
      el.scrollTop = 0;
    }

    textareaMeasureCache.set(el, {
      value: el.value,
      width: el.clientWidth,
      minHeight,
      height: nextHeight,
    });
  }

  restoreScrollSnapshots(snapshot);
}

export const NoteBlockEditor: React.FC<NoteBlockEditorProps> = ({
  blocks,
  linkedTasksByBlockId,
  headingColor,
  allPages = [],
  currentPageId = null,
  userId = '',
  nested = false,
  onChangeBlocks,
  onPromoteBlockToTask,
  onOpenLinkedTask,
  onNavigateToPage,
  onCreateSubpageInline,
  onOpenOrCreateDatabaseRowPage,
  onOpenModuleRoute,
}) => {
  const { theme, isDark } = useTheme();
  const { width } = useWindowDimensions();
  const isWideColumns = width >= 740;
  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(
    nested ? null : blocks[0]?.id ?? null
  );
  const [slashHighlightIdx, setSlashHighlightIdx] = useState(0);
  const [copiedBlockId, setCopiedBlockId] = useState<string | null>(null);
  const [lightboxBlock, setLightboxBlock] = useState<NoteBlock | null>(null);
  const [iconPickerBlockId, setIconPickerBlockId] = useState<string | null>(null);
  const editorContainerRef = useRef<View>(null);
  const inputRefs = useRef<Record<string, TextInput | null>>({});
  const swipeableRefs = useRef<Record<string, Swipeable | null>>({});
  const pendingFocusIdRef = useRef<string | null>(null);
  const lastFocusedWebElRef = useRef<{
    el: HTMLInputElement | HTMLTextAreaElement;
    start: number | null;
    end: number | null;
    blurredAt: number;
  } | null>(null);
  const latestBlocksRef = useRef<NoteBlock[]>(blocks);
  latestBlocksRef.current = blocks;

  useEffect(() => {
    const targetId = pendingFocusIdRef.current;
    const targetNode = targetId ? inputRefs.current[targetId] : null;
    if (targetNode) {
      if (Platform.OS === 'web') {
        const domNode = targetNode as unknown as HTMLElement | null;
        if (domNode && typeof domNode.focus === 'function') {
          domNode.focus({ preventScroll: true });
        } else {
          targetNode.focus();
        }
      } else {
        targetNode.focus();
      }
      pendingFocusIdRef.current = null;
    }
  }, [blocks]);

  useLayoutEffect(() => {
    if (Platform.OS !== 'web') return;
    syncWebTextareaHeightsBatch(
      editorContainerRef.current,
      blocks.map((block) => ({
        node: inputRefs.current[block.id] ?? null,
        minHeight: block.type === 'code' ? 54 : 0,
      }))
    );
  }, [blocks]);

  useEffect(() => {
    if (nested || Platform.OS !== 'web' || typeof window === 'undefined') {
      return undefined;
    }
    const rootEl = editorContainerRef.current as unknown as HTMLElement | null;
    if (!rootEl) return undefined;

    const anchorDisabledNodes: Array<{ el: HTMLElement; prev: string }> = [];
    let cur: HTMLElement | null = rootEl;
    while (cur) {
      const style = window.getComputedStyle(cur);
      const isRootOrScroll =
        cur === rootEl ||
        /(auto|scroll|overlay)/.test(style.overflowY) ||
        /(auto|scroll|overlay)/.test(style.overflowX);
      if (isRootOrScroll && cur.style) {
        const styleAny = cur.style as CSSStyleDeclaration & {
          overflowAnchor?: string;
        };
        anchorDisabledNodes.push({
          el: cur,
          prev: styleAny.overflowAnchor ?? '',
        });
        styleAny.overflowAnchor = 'none';
      }
      cur = cur.parentElement;
    }

    let lastObservedWidth = rootEl.clientWidth;
    const resyncForWidth = () => {
      const nextWidth = rootEl.clientWidth;
      if (nextWidth === lastObservedWidth) return;
      lastObservedWidth = nextWidth;
      syncWebTextareaHeightsBatch(
        editorContainerRef.current,
        latestBlocksRef.current.map((block) => ({
          node: inputRefs.current[block.id] ?? null,
          minHeight: block.type === 'code' ? 54 : 0,
        })),
        true
      );
    };

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(resyncForWidth);
      observer.observe(rootEl);
    }
    window.addEventListener('resize', resyncForWidth);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', resyncForWidth);
      for (const entry of anchorDisabledNodes) {
        const styleAny = entry.el.style as CSSStyleDeclaration & {
          overflowAnchor?: string;
        };
        styleAny.overflowAnchor = entry.prev;
      }
    };
  }, [nested]);

  useEffect(() => {
    if (
      nested ||
      Platform.OS !== 'web' ||
      typeof window === 'undefined' ||
      typeof document === 'undefined'
    ) {
      return undefined;
    }

    const isInsideEditor = (
      node: EventTarget | null
    ): node is HTMLInputElement | HTMLTextAreaElement => {
      const root = editorContainerRef.current as unknown as HTMLElement | null;
      if (!root || !(node instanceof HTMLElement)) return false;
      const isTextControl =
        node.tagName === 'TEXTAREA' || node.tagName === 'INPUT';
      return isTextControl && root.contains(node);
    };

    const captureSelection = (el: HTMLInputElement | HTMLTextAreaElement) => {
      try {
        return { start: el.selectionStart, end: el.selectionEnd };
      } catch {
        return { start: null, end: null };
      }
    };

    const handleFocusIn = (event: FocusEvent) => {
      if (isInsideEditor(event.target)) {
        const sel = captureSelection(event.target);
        lastFocusedWebElRef.current = {
          el: event.target,
          start: sel.start,
          end: sel.end,
          blurredAt: 0,
        };
      }
    };

    const handleFocusOut = (event: FocusEvent) => {
      const current = lastFocusedWebElRef.current;
      if (current && event.target === current.el) {
        const sel = captureSelection(current.el);
        lastFocusedWebElRef.current = {
          el: current.el,
          start: sel.start ?? current.start,
          end: sel.end ?? current.end,
          blurredAt: Date.now(),
        };
      }
    };

    const handleCapsLockEvent = (event: KeyboardEvent) => {
      if (event.key !== 'CapsLock' && event.code !== 'CapsLock') return;

      const active = document.activeElement;
      const tracked = lastFocusedWebElRef.current;
      let targetEl: HTMLInputElement | HTMLTextAreaElement | null = null;
      let sel: { start: number | null; end: number | null } = {
        start: null,
        end: null,
      };

      if (isInsideEditor(active)) {
        targetEl = active;
        sel = captureSelection(active);
      } else if (
        tracked &&
        tracked.el.isConnected &&
        Date.now() - tracked.blurredAt < 250 &&
        (active === null || active === document.body)
      ) {
        targetEl = tracked.el;
        sel = { start: tracked.start, end: tracked.end };
      }

      if (!targetEl) return;

      const restoreFocus = () => {
        if (!targetEl || !targetEl.isConnected) return;
        const nowActive = document.activeElement;
        if (nowActive === null || nowActive === document.body) {
          targetEl.focus({ preventScroll: true });
          if (sel.start !== null && sel.end !== null) {
            try {
              targetEl.setSelectionRange(sel.start, sel.end);
            } catch {
              // Ignorar
            }
          }
        }
      };

      requestAnimationFrame(restoreFocus);
      window.setTimeout(restoreFocus, 40);
    };

    document.addEventListener('focusin', handleFocusIn, true);
    document.addEventListener('focusout', handleFocusOut, true);
    window.addEventListener('keydown', handleCapsLockEvent, true);
    window.addEventListener('keyup', handleCapsLockEvent, true);
    return () => {
      document.removeEventListener('focusin', handleFocusIn, true);
      document.removeEventListener('focusout', handleFocusOut, true);
      window.removeEventListener('keydown', handleCapsLockEvent, true);
      window.removeEventListener('keyup', handleCapsLockEvent, true);
    };
  }, [nested]);

  const bodyTextColor = headingColor;
  const notePlaceholderColor = isDark
    ? 'rgba(245, 247, 250, 0.28)'
    : 'rgba(15, 17, 21, 0.30)';
  const subtleBorder = isDark
    ? 'rgba(255, 255, 255, 0.08)'
    : 'rgba(15, 17, 21, 0.08)';

  const updateBlockAt = (index: number, patch: Partial<NoteBlock>) => {
    const next = blocks.map((b, i) => (i === index ? { ...b, ...patch } : b));
    onChangeBlocks(next);
  };

  const updateBlockById = (blockId: string, patch: Partial<NoteBlock>) => {
    const current = latestBlocksRef.current;
    const next = current.map((b) => (b.id === blockId ? { ...b, ...patch } : b));
    latestBlocksRef.current = next;
    onChangeBlocks(next);
  };

  const insertCommandAfter = (index: number, cmd: SlashBlockCommand) => {
    const created = createBlockFromSlashCommand(cmd);
    const anchor = blocks[index];
    const anchorRank = anchor ? getHeadingRank(anchor.type) : null;
    const createdRank = getHeadingRank(created.type);

    // Si el bloque activo es un título colapsado:
    // - Si insertamos otro título de igual o mayor jerarquía, lo ubicamos al final de la sección colapsada.
    // - Si insertamos contenido normal, expandimos el título automáticamente para que el nuevo bloque sea visible.
    let insertPos = index + 1;
    let working = blocks;
    if (anchor && anchorRank !== null && anchor.isCollapsed) {
      if (createdRank !== null && createdRank <= anchorRank) {
        insertPos = getHeadingSectionEndIndex(blocks, index);
      } else {
        working = blocks.map((b, i) =>
          i === index ? { ...b, isCollapsed: false } : b
        );
      }
    }

    const next = [
      ...working.slice(0, insertPos),
      created,
      ...working.slice(insertPos),
    ];
    pendingFocusIdRef.current = created.id;
    setFocusedBlockId(created.id);
    onChangeBlocks(next);
    return created;
  };

  const handlePickAndUploadImageForBlock = async (
    targetBlockId: string,
    source: 'gallery' | 'camera' = 'gallery'
  ) => {
    const compressed = await pickAndCompressImage(source, 'inline');
    if (!compressed) return;

    const sizeKb = Math.max(1, Math.round(compressed.sizeBytes / 1024));
    updateBlockById(targetBlockId, {
      type: 'image',
      imageUrl: compressed.dataUrl,
      imageSizeKb: sizeKb,
      imageStatus: 'uploading',
    });

    const uploaded = await uploadCompressedImageToR2(compressed);
    updateBlockById(targetBlockId, {
      imageUrl: uploaded.url,
      imageKey: uploaded.key || undefined,
      imageSizeKb: Math.max(1, Math.round(uploaded.sizeBytes / 1024)),
      imageStatus: uploaded.uploadedToR2 ? 'r2' : 'local',
    });
  };

  const handleInsertImageAfter = async (
    index: number,
    source: 'gallery' | 'camera' = 'gallery'
  ) => {
    const compressed = await pickAndCompressImage(source, 'inline');
    if (!compressed) return;

    const sizeKb = Math.max(1, Math.round(compressed.sizeBytes / 1024));
    const imgBlock = createBlock('image', {
      imageUrl: compressed.dataUrl,
      imageSizeKb: sizeKb,
      imageStatus: 'uploading',
      imageWidthPercent: 100,
      imageAlign: 'center',
      caption: '',
      text: '',
    });

    const current = latestBlocksRef.current;
    const expanded = current.map((b, i) =>
      i === index && getHeadingRank(b.type) !== null && b.isCollapsed
        ? { ...b, isCollapsed: false }
        : b
    );
    const next = [
      ...expanded.slice(0, index + 1),
      imgBlock,
      ...expanded.slice(index + 1),
    ];
    latestBlocksRef.current = next;
    setFocusedBlockId(imgBlock.id);
    onChangeBlocks(next);

    const uploaded = await uploadCompressedImageToR2(compressed);
    updateBlockById(imgBlock.id, {
      imageUrl: uploaded.url,
      imageKey: uploaded.key || undefined,
      imageSizeKb: Math.max(1, Math.round(uploaded.sizeBytes / 1024)),
      imageStatus: uploaded.uploadedToR2 ? 'r2' : 'local',
    });
  };

  const handleRetryUploadToR2 = async (block: NoteBlock) => {
    if (!block.imageUrl || !block.imageUrl.startsWith('data:image/')) return;
    const match = block.imageUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (!match) return;

    const contentType =
      match[1] === 'image/jpeg' ? ('image/jpeg' as const) : ('image/webp' as const);
    const base64 = match[2] ?? '';
    const sizeBytes = Math.floor((base64.length * 3) / 4);

    updateBlockById(block.id, { imageStatus: 'uploading' });
    const uploaded = await uploadCompressedImageToR2({
      dataUrl: block.imageUrl,
      base64,
      contentType,
      sizeBytes,
    });
    updateBlockById(block.id, {
      imageUrl: uploaded.url,
      imageKey: uploaded.key || undefined,
      imageSizeKb: Math.max(1, Math.round(uploaded.sizeBytes / 1024)),
      imageStatus: uploaded.uploadedToR2 ? 'r2' : 'local',
    });
  };

  const removeBlockAt = (index: number) => {
    if (blocks.length <= 1) {
      const reset = createBlock('paragraph', { text: '' });
      pendingFocusIdRef.current = reset.id;
      setFocusedBlockId(reset.id);
      onChangeBlocks([reset]);
      return;
    }
    const prevBlock = blocks[Math.max(0, index - 1)];
    const next = blocks.filter((_, i) => i !== index);
    if (prevBlock) {
      pendingFocusIdRef.current = prevBlock.id;
      setFocusedBlockId(prevBlock.id);
    }
    onChangeBlocks(next);
  };

  const moveBlock = (index: number, direction: -1 | 1) => {
    const current = blocks[index];
    if (!current) return;

    // Si es un título colapsado, mueve la sección completa (título + todo su contenido agrupado)
    const isCollapsedHeading =
      getHeadingRank(current.type) !== null && Boolean(current.isCollapsed);
    if (isCollapsedHeading) {
      const sectionEnd = getHeadingSectionEndIndex(blocks, index);
      const sectionLen = sectionEnd - index;
      const group = blocks.slice(index, sectionEnd);
      const remaining = [...blocks.slice(0, index), ...blocks.slice(sectionEnd)];

      if (direction === -1) {
        if (index === 0) return;
        // Saltar sobre el bloque anterior (o sobre toda una sección colapsada anterior si aplica)
        let targetIdx = index - 1;
        while (targetIdx > 0 && hiddenIndices.has(targetIdx)) {
          targetIdx -= 1;
        }
        const next = [
          ...remaining.slice(0, targetIdx),
          ...group,
          ...remaining.slice(targetIdx),
        ];
        onChangeBlocks(next);
        return;
      }

      if (sectionEnd >= blocks.length) return;
      // Saltar sobre el siguiente bloque visible (y si es otro título colapsado, sobre toda su sección)
      const nextBlock = blocks[sectionEnd];
      const nextSkipEnd =
        nextBlock &&
        getHeadingRank(nextBlock.type) !== null &&
        nextBlock.isCollapsed
          ? getHeadingSectionEndIndex(blocks, sectionEnd)
          : sectionEnd + 1;
      const insertAtInRemaining = Math.max(0, nextSkipEnd - sectionLen);
      const next = [
        ...remaining.slice(0, insertAtInRemaining),
        ...group,
        ...remaining.slice(insertAtInRemaining),
      ];
      onChangeBlocks(next);
      return;
    }

    const target = index + direction;
    if (target < 0 || target >= blocks.length) return;
    const next = [...blocks];
    const [moved] = next.splice(index, 1);
    if (!moved) return;
    next.splice(target, 0, moved);
    onChangeBlocks(next);
  };

  const handleTextChange = (index: number, block: NoteBlock, rawText: string) => {
    if (block.type === 'checklist' && rawText.includes('\n')) {
      const nlIdx = rawText.indexOf('\n');
      const before = rawText.slice(0, nlIdx);
      const after = rawText.slice(nlIdx + 1);

      if (!before.trim() && !after.trim()) {
        pendingFocusIdRef.current = block.id;
        setFocusedBlockId(block.id);
        updateBlockAt(index, { type: 'paragraph', text: '', checked: undefined });
        return;
      }

      const created = createBlock('checklist', { text: after });
      const next = [
        ...blocks.slice(0, index),
        { ...block, text: before },
        created,
        ...blocks.slice(index + 1),
      ];
      pendingFocusIdRef.current = created.id;
      setFocusedBlockId(created.id);
      onChangeBlocks(next);
      return;
    }

    const transformed = detectLiveMarkdownShortcut(block, rawText);
    if (transformed) {
      pendingFocusIdRef.current = transformed.id;
      const next = blocks.map((b, i) => (i === index ? transformed : b));
      onChangeBlocks(next);
      return;
    }

    updateBlockAt(index, { text: rawText });
  };

  const handleSlashSelect = (index: number, cmd: SlashBlockCommand) => {
    const current = blocks[index];
    if (!current) return;
    const fresh = createBlockFromSlashCommand(cmd);
    const converted: NoteBlock = { ...fresh, id: current.id };
    const next = blocks.map((b, i) => (i === index ? converted : b));
    pendingFocusIdRef.current = converted.id;
    onChangeBlocks(next);
    if (cmd.type === 'image') {
      void handlePickAndUploadImageForBlock(current.id, 'gallery');
    }
  };

  const handleConvertParagraphToPageLink = (index: number, targetPage: NotePageRecord) => {
    const current = blocks[index];
    if (!current) return;
    const converted = createBlock('page_link', {
      id: current.id,
      linkedPageId: targetPage.id,
      linkedPageTitle: getNoteDisplayTitle(targetPage),
      text: getNoteDisplayTitle(targetPage),
    });
    const next = blocks.map((b, i) => (i === index ? converted : b));
    onChangeBlocks(next);
  };

  const handleCopyCode = async (block: NoteBlock) => {
    const ok = await copyTextToClipboard(block.text);
    if (ok) {
      setCopiedBlockId(block.id);
      setTimeout(() => {
        setCopiedBlockId((prev) => (prev === block.id ? null : prev));
      }, 1600);
    }
  };

  const getCalloutColors = (tone: CalloutTone = 'idea') => {
    switch (tone) {
      case 'warning':
        return {
          bg: theme.warningSoft,
          border: 'rgba(245, 158, 11, 0.35)',
          icon: theme.warning,
        };
      case 'info':
        return {
          bg: isDark ? 'rgba(148, 154, 166, 0.14)' : 'rgba(15, 17, 21, 0.05)',
          border: theme.glassBorderStrong,
          icon: theme.textPrimary,
        };
      case 'focus':
      case 'idea':
      default:
        return {
          bg: theme.accentPrimarySoft,
          border: theme.accentPrimaryBorder,
          icon: theme.accentPrimaryLink,
        };
    }
  };

  const activeBlockIndex = useMemo(
    () => blocks.findIndex((b) => b.id === focusedBlockId),
    [blocks, focusedBlockId]
  );

  const activeSlashState = useMemo(() => {
    if (activeBlockIndex < 0) return null;
    const activeBlock = blocks[activeBlockIndex];
    if (
      !activeBlock ||
      activeBlock.type !== 'paragraph' ||
      !activeBlock.text.startsWith('/') ||
      activeBlock.text.includes('\n')
    ) {
      return null;
    }
    const query = activeBlock.text.slice(1).toLowerCase().trim();
    const commands = SLASH_BLOCK_COMMANDS.filter((cmd) => {
      if (nested && (cmd.type === 'columns' || cmd.type === 'database')) {
        return false;
      }
      return (
        !query ||
        cmd.label.toLowerCase().includes(query) ||
        cmd.slash.toLowerCase().includes(query) ||
        cmd.hint.toLowerCase().includes(query)
      );
    });
    return { index: activeBlockIndex, query, commands };
  }, [activeBlockIndex, blocks, nested]);

  useEffect(() => {
    setSlashHighlightIdx(0);
  }, [activeSlashState?.index, activeSlashState?.query]);

  // Navegación por teclado en Web para el menú "/" (ArrowUp, ArrowDown, Enter, Escape)
  useEffect(() => {
    if (!activeSlashState || Platform.OS !== 'web' || typeof window === 'undefined') {
      return undefined;
    }
    const handleSlashKeys = (event: KeyboardEvent) => {
      const count = activeSlashState.commands.length;
      if (event.key === 'Escape') {
        event.preventDefault();
        updateBlockAt(activeSlashState.index, { text: '' });
      } else if (event.key === 'ArrowDown' && count > 0) {
        event.preventDefault();
        setSlashHighlightIdx((prev) => (prev + 1) % count);
      } else if (event.key === 'ArrowUp' && count > 0) {
        event.preventDefault();
        setSlashHighlightIdx((prev) => (prev - 1 + count) % count);
      } else if (event.key === 'Enter' && !event.shiftKey && count > 0) {
        const picked =
          activeSlashState.commands[
            Math.min(slashHighlightIdx, count - 1)
          ];
        if (picked) {
          event.preventDefault();
          handleSlashSelect(activeSlashState.index, picked);
        }
      }
    };
    window.addEventListener('keydown', handleSlashKeys, true);
    return () => window.removeEventListener('keydown', handleSlashKeys, true);
  }, [activeSlashState, slashHighlightIdx]);

  const renderSlashBadgeIcon = (cmd: SlashBlockCommand, isHighlighted: boolean) => {
    const iconColor = isHighlighted ? theme.accentPrimaryLink : theme.textSecondary;
    if (cmd.id === 'paragraph') {
      return <Text style={[styles.slashGlyphText, { color: iconColor }]}>T</Text>;
    }
    if (cmd.id === 'h1' || cmd.id === 'h2' || cmd.id === 'h3') {
      return (
        <Text style={[styles.slashGlyphHeading, { color: iconColor }]}>
          {cmd.id.toUpperCase()}
        </Text>
      );
    }
    if (cmd.id === 'quote') {
      return <Text style={[styles.slashGlyphQuote, { color: iconColor }]}>”</Text>;
    }
    if (cmd.type === 'checklist') return <Checklist size={15} color={iconColor} />;
    if (cmd.type === 'callout') return <Lightbulb size={15} color={iconColor} />;
    if (cmd.type === 'code') return <Code size={15} color={iconColor} />;
    if (cmd.type === 'divider') return <Minus size={15} color={iconColor} strokeWidth={2.2} />;
    if (cmd.type === 'toggle') return <ChevronRight size={15} color={iconColor} strokeWidth={2.2} />;
    if (cmd.type === 'columns' || cmd.type === 'table') return <LayoutGrid size={15} color={iconColor} />;
    if (cmd.type === 'page_link') return <Link size={15} color={iconColor} strokeWidth={2} />;
    if (cmd.type === 'image' || cmd.type === 'gallery') return <Gallery size={15} color={iconColor} />;
    if (cmd.type === 'database') {
      if (cmd.databaseView === 'calendar') return <Calendar size={15} color="#EA580C" />;
      return <Database size={15} color="#EA580C" />;
    }
    if (cmd.type === 'live_widget') {
      if (cmd.liveWidgetKind === 'university_board' || cmd.liveWidgetKind === 'university_calendar') {
        return <GraduationCap size={15} color="#EA580C" />;
      }
      if (cmd.liveWidgetKind === 'upcoming_events') return <Calendar size={15} color="#2563EB" />;
      if (cmd.liveWidgetKind === 'today_tasks') return <ListCheck size={15} color={theme.accentPrimaryLink} />;
      return <CheckSquare size={15} color="#10B981" />;
    }
    return <Sparkles size={15} color={iconColor} />;
  };

  // Agrupación automática de secciones bajo títulos H1 / H2 / H3 (colapsables con flecha y sincronizados)
  const {
    hiddenIndices,
    sectionStatsByIndex,
    collapsibleHeadingIndices,
    allHeadingsCollapsed,
  } = useMemo(() => {
    const hidden = new Set<number>();
    const stats = new Map<
      number,
      {
        childCount: number;
        checklistDone: number;
        checklistTotal: number;
        endIndex: number;
      }
    >();
    const headingIdxs: number[] = [];
    let collapsedMinRank: number | null = null;

    for (let i = 0; i < blocks.length; i += 1) {
      const b = blocks[i]!;
      const rank = getHeadingRank(b.type);

      if (rank !== null) {
        if (collapsedMinRank !== null && rank <= collapsedMinRank) {
          collapsedMinRank = null;
        }

        const endIndex = getHeadingSectionEndIndex(blocks, i);
        const childSlice = blocks.slice(i + 1, endIndex);
        const checkStats = computeChecklistProgress(childSlice);
        stats.set(i, {
          childCount: childSlice.length,
          checklistDone: checkStats.done,
          checklistTotal: checkStats.total,
          endIndex,
        });
        if (childSlice.length > 0) {
          headingIdxs.push(i);
        }

        if (collapsedMinRank !== null) {
          hidden.add(i);
        } else if (b.isCollapsed) {
          collapsedMinRank = rank;
        }
      } else if (collapsedMinRank !== null) {
        hidden.add(i);
      }
    }

    const allCollapsed =
      headingIdxs.length > 0 &&
      headingIdxs.every((idx) => Boolean(blocks[idx]?.isCollapsed));

    return {
      hiddenIndices: hidden,
      sectionStatsByIndex: stats,
      collapsibleHeadingIndices: headingIdxs,
      allHeadingsCollapsed: allCollapsed,
    };
  }, [blocks]);

  const handleToggleAllHeadings = () => {
    if (collapsibleHeadingIndices.length === 0) return;
    const nextCollapsed = !allHeadingsCollapsed;
    const targetSet = new Set(collapsibleHeadingIndices);
    const next = blocks.map((b, i) =>
      targetSet.has(i) ? { ...b, isCollapsed: nextCollapsed } : b
    );
    onChangeBlocks(next);
  };

  const quickCommands = useMemo(() => {
    const byId = new Map(SLASH_BLOCK_COMMANDS.map((c) => [c.id, c]));
    return QUICK_ADD_COMMAND_IDS.map((id) => byId.get(id)).filter(
      (c): c is SlashBlockCommand => Boolean(c)
    );
  }, []);

  return (
    <View ref={editorContainerRef} style={[styles.container, nested && styles.containerNested]}>
      {/* Pista discreta de comandos + botón Contraer/Expandir títulos */}
      {!nested ? (
        <View style={styles.hintsRow}>
          <Text style={[styles.hintText, { color: theme.textMuted }]}>
            Escribe{' '}
            <Text style={[styles.hintCode, { color: theme.accentPrimaryLink }]}>/</Text>{' '}
            para bloques, bases de datos o vistas vivas ·{' '}
            <Text style={[styles.hintCode, { color: theme.textSecondary }]}>[[</Text>{' '}
            para enlazar páginas ·{' '}
            <Text style={[styles.hintCode, { color: theme.textSecondary }]}>&gt;&gt; </Text>
            toggle
            {Platform.OS === 'web' ? ' · Ctrl/Cmd+V para pegar imágenes' : ''}
          </Text>
          {collapsibleHeadingIndices.length > 0 ? (
            <Pressable
              onPress={handleToggleAllHeadings}
              style={({ pressed }) => [
                styles.collapseAllBtn,
                {
                  backgroundColor: theme.pillBg,
                  borderColor: subtleBorder,
                  opacity: pressed ? 0.78 : 1,
                },
              ]}
            >
              {allHeadingsCollapsed ? (
                <ChevronRight size={11} color={theme.textSecondary} strokeWidth={2.2} />
              ) : (
                <ChevronDown size={11} color={theme.textSecondary} strokeWidth={2.2} />
              )}
              <Text
                style={[styles.collapseAllText, { color: theme.textSecondary }]}
              >
                {allHeadingsCollapsed ? 'Expandir todo' : 'Contraer todo'}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* Lista de bloques */}
      <View style={styles.blocksList}>
        {blocks.map((block, index) => {
          if (hiddenIndices.has(index)) {
            return null;
          }

          const isFocused = focusedBlockId === block.id;
          const linkedTask = linkedTasksByBlockId[block.id];
          const canSendToToday =
            (block.type === 'paragraph' || block.type === 'checklist') &&
            block.text.trim().length > 0;

          const showSlashMenu =
            isFocused &&
            block.type === 'paragraph' &&
            block.text.startsWith('/') &&
            !block.text.includes('\n');
          const slashQuery = showSlashMenu
            ? block.text.slice(1).toLowerCase().trim()
            : '';
          const slashCommands = showSlashMenu
            ? SLASH_BLOCK_COMMANDS.filter((cmd) => {
                if (nested && (cmd.type === 'columns' || cmd.type === 'database')) {
                  return false;
                }
                return (
                  !slashQuery ||
                  cmd.label.toLowerCase().includes(slashQuery) ||
                  cmd.slash.toLowerCase().includes(slashQuery) ||
                  cmd.hint.toLowerCase().includes(slashQuery)
                );
              })
            : [];

          // Autocompletado [[Página]]
          const showWikiLinkMenu =
            isFocused &&
            block.type === 'paragraph' &&
            block.text.startsWith('[[') &&
            !block.text.includes('\n');
          const wikiQuery = showWikiLinkMenu
            ? block.text.slice(2).replace(/\]\]$/, '').trim().toLowerCase()
            : '';
          const wikiCandidates = showWikiLinkMenu
            ? allPages
                .filter((p) => p.id !== currentPageId)
                .filter(
                  (p) =>
                    !wikiQuery ||
                    getNoteDisplayTitle(p).toLowerCase().includes(wikiQuery)
                )
                .slice(0, 6)
            : [];

          const blockTintDef = block.blockColor
            ? NOTE_BLOCK_COLORS[block.blockColor]
            : undefined;
          const blockTintStyle =
            blockTintDef && block.blockColor && block.blockColor !== 'default'
              ? {
                  backgroundColor: isDark
                    ? blockTintDef.bgDark
                    : blockTintDef.bgLight,
                  borderColor: isDark
                    ? blockTintDef.borderDark
                    : blockTintDef.borderLight,
                  borderWidth: 1,
                  borderRadius: 10,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                }
              : undefined;

          const supportsBlockColor =
            block.type === 'paragraph' ||
            block.type === 'h1' ||
            block.type === 'h2' ||
            block.type === 'h3' ||
            block.type === 'quote' ||
            block.type === 'toggle';

          const renderBlockToolbar = () => {
            if (showSlashMenu || showWikiLinkMenu) return null;
            if (!isFocused && !linkedTask) return null;
            return (
              <View style={styles.blockToolbarRow}>
                {linkedTask ? (
                  <Pressable
                    onPress={() => onOpenLinkedTask?.(linkedTask)}
                    style={[
                      styles.linkedPill,
                      {
                        backgroundColor: linkedTask.isCompleted
                          ? theme.successSoft
                          : theme.accentPrimarySoft,
                        borderColor: linkedTask.isCompleted
                          ? 'rgba(52, 211, 153, 0.35)'
                          : theme.accentPrimaryBorder,
                      },
                    ]}
                  >
                    <Link
                      size={11}
                      color={
                        linkedTask.isCompleted
                          ? theme.success
                          : theme.accentPrimaryLink
                      }
                      strokeWidth={2}
                    />
                    <Text
                      style={[
                        styles.linkedPillText,
                        {
                          color: linkedTask.isCompleted
                            ? theme.success
                            : theme.accentPrimaryLink,
                        },
                      ]}
                    >
                      {linkedTask.isCompleted ? 'Hecha en Hoy' : 'En Hoy →'}
                    </Text>
                  </Pressable>
                ) : canSendToToday && isFocused ? (
                  <Pressable
                    onPress={() => onPromoteBlockToTask(block)}
                    style={[
                      styles.sendTodayBtn,
                      {
                        backgroundColor: theme.accentPrimarySoft,
                        borderColor: theme.accentPrimaryBorder,
                      },
                    ]}
                  >
                    <Checklist size={12} color={theme.accentPrimaryLink} />
                    <Text
                      style={[
                        styles.sendTodayText,
                        { color: theme.accentPrimaryLink },
                      ]}
                    >
                      Enviar a Hoy
                    </Text>
                  </Pressable>
                ) : null}

                {isFocused &&
                (block.type === 'h1' ||
                  block.type === 'h2' ||
                  block.type === 'h3' ||
                  block.type === 'toggle') ? (
                  <Pressable
                    onPress={() => setIconPickerBlockId(block.id)}
                    style={[
                      styles.headingIconToolPill,
                      {
                        backgroundColor: block.iconStyle
                          ? theme.accentPrimarySoft
                          : theme.pillBg,
                        borderColor: block.iconStyle
                          ? theme.accentPrimaryBorder
                          : subtleBorder,
                      },
                    ]}
                  >
                    {block.iconStyle ? (
                      <NotePageIcon
                        iconStyle={block.iconStyle}
                        size={12}
                        defaultColor={theme.accentPrimaryLink}
                        rounded={3}
                      />
                    ) : (
                      <Sparkles size={11} color={theme.textSecondary} />
                    )}
                    <Text
                      style={[
                        styles.headingIconToolText,
                        {
                          color: block.iconStyle
                            ? theme.accentPrimaryLink
                            : theme.textSecondary,
                        },
                      ]}
                    >
                      {block.iconStyle ? 'Ícono' : '+ Ícono'}
                    </Text>
                  </Pressable>
                ) : null}

                {isFocused && supportsBlockColor ? (
                  <View style={styles.colorDotsRow}>
                    {BLOCK_COLOR_ORDER.map((cid) => {
                      const c = NOTE_BLOCK_COLORS[cid];
                      const active = (block.blockColor ?? 'default') === cid;
                      return (
                        <Pressable
                          key={cid}
                          onPress={() =>
                            updateBlockAt(index, {
                              blockColor: cid === 'default' ? undefined : cid,
                            })
                          }
                          accessibilityLabel={`Fondo ${c.label}`}
                          style={[
                            styles.colorDotBtn,
                            {
                              backgroundColor:
                                cid === 'default' ? theme.card : c.swatch,
                              borderColor: active
                                ? theme.textPrimary
                                : subtleBorder,
                            },
                          ]}
                        />
                      );
                    })}
                  </View>
                ) : null}

                {isFocused ? (
                  <View style={styles.blockOrderBtns}>
                    <Pressable
                      onPress={() => moveBlock(index, -1)}
                      disabled={index === 0}
                      hitSlop={6}
                      style={[
                        styles.miniToolBtn,
                        {
                          backgroundColor: theme.pillBg,
                          opacity: index === 0 ? 0.35 : 1,
                        },
                      ]}
                    >
                      <ArrowUp size={11} color={theme.textSecondary} strokeWidth={2} />
                    </Pressable>
                    <Pressable
                      onPress={() => moveBlock(index, 1)}
                      disabled={index === blocks.length - 1}
                      hitSlop={6}
                      style={[
                        styles.miniToolBtn,
                        {
                          backgroundColor: theme.pillBg,
                          opacity: index === blocks.length - 1 ? 0.35 : 1,
                        },
                      ]}
                    >
                      <ArrowDown size={11} color={theme.textSecondary} strokeWidth={2} />
                    </Pressable>
                    <Pressable
                      onPress={() => removeBlockAt(index)}
                      hitSlop={6}
                      style={[
                        styles.miniToolBtn,
                        { backgroundColor: theme.dangerSoft },
                      ]}
                    >
                      <Trash2 size={11} color={theme.danger} />
                    </Pressable>
                  </View>
                ) : null}
              </View>
            );
          };

          const renderInnerBlock = () => {
            // --- BASE DE DATOS EMBEBIDA ---
            if (block.type === 'database' && block.database) {
              return (
                <NoteDatabaseBlock
                  database={block.database}
                  allPages={allPages}
                  isFocused={isFocused}
                  onFocus={() => setFocusedBlockId(block.id)}
                  onChangeDatabase={(nextDb) =>
                    updateBlockAt(index, { database: nextDb })
                  }
                  onOpenOrCreateRowPage={(row, onAttachPageId) => {
                    onOpenOrCreateDatabaseRowPage?.(row, onAttachPageId);
                  }}
                  onRemoveBlock={() => removeBlockAt(index)}
                />
              );
            }

            // --- BLOQUE VIVO DE ORGANIZA ---
            if (block.type === 'live_widget' && block.liveWidget) {
              return (
                <NoteLiveWidgetBlock
                  config={block.liveWidget}
                  userId={userId}
                  isFocused={isFocused}
                  onFocus={() => setFocusedBlockId(block.id)}
                  onChangeConfig={(nextCfg) =>
                    updateBlockAt(index, { liveWidget: nextCfg })
                  }
                  onOpenModuleRoute={onOpenModuleRoute}
                  onRemoveBlock={() => removeBlockAt(index)}
                />
              );
            }

            // --- GALERÍA DE IMÁGENES ---
            if (block.type === 'gallery') {
              return (
                <NoteImageGalleryBlock
                  items={block.galleryItems ?? []}
                  isFocused={isFocused}
                  onFocus={() => setFocusedBlockId(block.id)}
                  onChangeItems={(nextItems) =>
                    updateBlockAt(index, { galleryItems: nextItems })
                  }
                  onRemoveBlock={() => removeBlockAt(index)}
                />
              );
            }

            // --- TABLA SIMPLE ---
            if (block.type === 'table') {
              return (
                <NoteSimpleTableBlock
                  rows={block.tableRows ?? []}
                  hasHeader={block.tableHeader ?? true}
                  isFocused={isFocused}
                  onFocus={() => setFocusedBlockId(block.id)}
                  onChangeTable={(nextRows, nextHeader) =>
                    updateBlockAt(index, {
                      tableRows: nextRows,
                      tableHeader: nextHeader,
                    })
                  }
                  onRemoveBlock={() => removeBlockAt(index)}
                />
              );
            }

            // --- ENLACE A PÁGINA / SUBPÁGINA INLINE ---
            if (block.type === 'page_link') {
              return (
                <NotePageLinkBlock
                  linkedPageId={block.linkedPageId}
                  linkedPageTitle={block.linkedPageTitle}
                  allPages={allPages}
                  currentPageId={currentPageId}
                  isFocused={isFocused}
                  onFocus={() => setFocusedBlockId(block.id)}
                  onSelectLinkedPage={(target) =>
                    updateBlockAt(index, {
                      linkedPageId: target.id,
                      linkedPageTitle: getNoteDisplayTitle(target),
                      text: getNoteDisplayTitle(target),
                    })
                  }
                  onCreateAndLinkSubpage={(title) => {
                    const created = onCreateSubpageInline?.(title);
                    if (created) {
                      updateBlockAt(index, {
                        linkedPageId: created.id,
                        linkedPageTitle: getNoteDisplayTitle(created),
                        text: getNoteDisplayTitle(created),
                      });
                    }
                  }}
                  onNavigateToPage={(pid) => onNavigateToPage?.(pid)}
                  onRemoveBlock={() => removeBlockAt(index)}
                />
              );
            }

            // --- DESPLEGABLE (TOGGLE) ---
            if (block.type === 'toggle') {
              const isOpen = block.isOpen ?? true;
              const children =
                block.children && block.children.length > 0
                  ? block.children
                  : [createBlock('paragraph', { text: '' })];

              return (
                <View style={[styles.toggleBox, blockTintStyle]}>
                  <View style={styles.toggleHeaderRow}>
                    <Pressable
                      onPress={() => updateBlockAt(index, { isOpen: !isOpen })}
                      hitSlop={8}
                      style={[
                        styles.toggleChevronBtn,
                        { backgroundColor: theme.pillBg },
                      ]}
                    >
                      {isOpen ? (
                        <ChevronDown
                          size={13}
                          color={theme.textPrimary}
                          strokeWidth={2.2}
                        />
                      ) : (
                        <ChevronRight
                          size={13}
                          color={theme.textPrimary}
                          strokeWidth={2.2}
                        />
                      )}
                    </Pressable>
                    {block.iconStyle ? (
                      <Pressable
                        onPress={() => setIconPickerBlockId(block.id)}
                        hitSlop={6}
                        accessibilityLabel="Cambiar ícono del desplegable"
                        style={styles.headingIconBtn}
                      >
                        <NotePageIcon
                          iconStyle={block.iconStyle}
                          size={16}
                          defaultColor={theme.accentPrimaryLink}
                          rounded={4}
                        />
                      </Pressable>
                    ) : null}
                    <TextInput
                      ref={(el) => {
                        inputRefs.current[block.id] = el;
                      }}
                      value={block.text}
                      onFocus={() => setFocusedBlockId(block.id)}
                      onChangeText={(txt) => updateBlockAt(index, { text: txt })}
                      placeholder="Título del desplegable..."
                      placeholderTextColor={notePlaceholderColor}
                      multiline
                      scrollEnabled={Platform.OS === 'web' ? undefined : false}
                      numberOfLines={Platform.OS === 'web' ? 1 : undefined}
                      style={[styles.toggleTitleInput, { color: bodyTextColor }]}
                    />
                  </View>

                  {isOpen ? (
                    <View
                      style={[
                        styles.toggleChildrenWrap,
                        { borderLeftColor: subtleBorder },
                      ]}
                    >
                      <NoteBlockEditor
                        blocks={children}
                        linkedTasksByBlockId={linkedTasksByBlockId}
                        headingColor={headingColor}
                        allPages={allPages}
                        currentPageId={currentPageId}
                        userId={userId}
                        nested
                        onChangeBlocks={(nextChildren) =>
                          updateBlockAt(index, { children: nextChildren })
                        }
                        onPromoteBlockToTask={onPromoteBlockToTask}
                        onOpenLinkedTask={onOpenLinkedTask}
                        onNavigateToPage={onNavigateToPage}
                        onCreateSubpageInline={onCreateSubpageInline}
                        onOpenOrCreateDatabaseRowPage={onOpenOrCreateDatabaseRowPage}
                        onOpenModuleRoute={onOpenModuleRoute}
                      />
                    </View>
                  ) : null}

                  {renderBlockToolbar()}
                </View>
              );
            }

            // --- COLUMNAS LADO A LADO (2 o 3 columnas) ---
            if (block.type === 'columns') {
              const columns =
                block.columns && block.columns.length >= 2
                  ? block.columns
                  : [
                      [createBlock('paragraph', { text: '' })],
                      [createBlock('paragraph', { text: '' })],
                    ];

              return (
                <View
                  style={[
                    styles.columnsShell,
                    {
                      borderColor: isFocused
                        ? theme.accentPrimaryBorder
                        : subtleBorder,
                    },
                  ]}
                >
                  <View style={styles.columnsHeaderBar}>
                    <Text style={[styles.columnsTag, { color: theme.textMuted }]}>
                      {columns.length} columnas
                    </Text>
                    <View style={styles.columnsHeaderActions}>
                      <Pressable
                        onPress={() => {
                          if (columns.length === 2) {
                            updateBlockAt(index, {
                              columns: [
                                ...columns,
                                [createBlock('paragraph', { text: '' })],
                              ],
                            });
                          } else {
                            const merged = [...columns[1]!, ...columns[2]!];
                            updateBlockAt(index, {
                              columns: [columns[0]!, merged],
                            });
                          }
                        }}
                        style={[
                          styles.colSwitchBtn,
                          { backgroundColor: theme.pillBg },
                        ]}
                      >
                        <Text
                          style={[
                            styles.colSwitchText,
                            { color: theme.textSecondary },
                          ]}
                        >
                          {columns.length === 2 ? '+ 3ra col' : '2 cols'}
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => removeBlockAt(index)}
                        hitSlop={6}
                        style={[
                          styles.miniToolBtn,
                          { backgroundColor: theme.dangerSoft },
                        ]}
                      >
                        <Trash2 size={11} color={theme.danger} />
                      </Pressable>
                    </View>
                  </View>

                  <View
                    style={[
                      styles.columnsGrid,
                      isWideColumns && styles.columnsGridRow,
                    ]}
                  >
                    {columns.map((colBlocks, colIdx) => (
                      <View
                        key={`${block.id}_col_${colIdx}`}
                        style={[
                          styles.columnPane,
                          isWideColumns && styles.columnPaneWide,
                          {
                            borderColor: subtleBorder,
                            backgroundColor: isDark
                              ? 'rgba(255,255,255,0.015)'
                              : 'rgba(15,17,21,0.015)',
                          },
                        ]}
                      >
                        <NoteBlockEditor
                          blocks={colBlocks}
                          linkedTasksByBlockId={linkedTasksByBlockId}
                          headingColor={headingColor}
                          allPages={allPages}
                          currentPageId={currentPageId}
                          userId={userId}
                          nested
                          onChangeBlocks={(nextColBlocks) => {
                            const nextCols = columns.map((c, ci) =>
                              ci === colIdx ? nextColBlocks : c
                            );
                            updateBlockAt(index, { columns: nextCols });
                          }}
                          onPromoteBlockToTask={onPromoteBlockToTask}
                          onOpenLinkedTask={onOpenLinkedTask}
                          onNavigateToPage={onNavigateToPage}
                          onCreateSubpageInline={onCreateSubpageInline}
                          onOpenOrCreateDatabaseRowPage={
                            onOpenOrCreateDatabaseRowPage
                          }
                          onOpenModuleRoute={onOpenModuleRoute}
                        />
                        <Pressable
                          onPress={() => {
                            const nextCols = columns.map((c, ci) =>
                              ci === colIdx
                                ? [...c, createBlock('paragraph', { text: '' })]
                                : c
                            );
                            updateBlockAt(index, { columns: nextCols });
                          }}
                          style={styles.colAddBlockBtn}
                        >
                          <Plus size={11} color={theme.textMuted} strokeWidth={2} />
                          <Text
                            style={[
                              styles.colAddBlockText,
                              { color: theme.textMuted },
                            ]}
                          >
                            Bloque
                          </Text>
                        </Pressable>
                      </View>
                    ))}
                  </View>
                </View>
              );
            }

            // --- CITA EDITORIAL (QUOTE) ---
            if (block.type === 'quote') {
              return (
                <View style={[styles.blockWrap, blockTintStyle]}>
                  <View
                    style={[
                      styles.quoteBox,
                      { borderLeftColor: theme.accentPrimary },
                    ]}
                  >
                    <TextInput
                      ref={(el) => {
                        inputRefs.current[block.id] = el;
                      }}
                      value={block.text}
                      onFocus={() => setFocusedBlockId(block.id)}
                      onChangeText={(txt) => handleTextChange(index, block, txt)}
                      placeholder="Cita destacada o reflexión..."
                      placeholderTextColor={notePlaceholderColor}
                      multiline
                      scrollEnabled={Platform.OS === 'web' ? undefined : false}
                      numberOfLines={Platform.OS === 'web' ? 1 : undefined}
                      blurOnSubmit={false}
                      style={[styles.quoteInput, { color: bodyTextColor }]}
                    />
                  </View>
                  {renderBlockToolbar()}
                </View>
              );
            }

            // --- IMAGEN ENRIQUECIDA (tamaño ajustable + alineación + lightbox) ---
            if (block.type === 'image') {
              const hasImage = Boolean(block.imageUrl);
              const imgPct = block.imageWidthPercent ?? 100;
              const imgAlign = block.imageAlign ?? 'center';
              const isLocalFallback =
                block.imageStatus === 'local' &&
                Boolean(block.imageUrl?.startsWith('data:image/'));
              const statusLabel =
                block.imageStatus === 'uploading'
                  ? 'Subiendo a R2...'
                  : block.imageStatus === 'r2'
                    ? `R2${block.imageSizeKb ? ` · ${block.imageSizeKb} KB` : ''}`
                    : `Local${block.imageSizeKb ? ` · ${block.imageSizeKb} KB` : ''}`;

              return (
                <View
                  style={[
                    styles.imageOuterAlign,
                    {
                      alignItems:
                        imgAlign === 'center' ? 'center' : 'flex-start',
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.imageCard,
                      {
                        width: `${imgPct}%`,
                        backgroundColor: theme.cardElevated,
                        borderColor: isFocused
                          ? theme.accentPrimaryBorder
                          : subtleBorder,
                      },
                    ]}
                  >
                    {hasImage ? (
                      <>
                        <Pressable
                          onPress={() => {
                            setFocusedBlockId(block.id);
                            setLightboxBlock(block);
                          }}
                          style={styles.imagePreviewWrap}
                        >
                          <Image
                            source={{ uri: block.imageUrl }}
                            style={[
                              styles.imagePreview,
                              imgPct === 45 && { height: 156 },
                              imgPct === 70 && { height: 210 },
                              imgPct === 100 && { height: 260 },
                            ]}
                            resizeMode="cover"
                          />
                        </Pressable>

                        <View style={styles.imageFooterRow}>
                          <View style={styles.imageLeftPills}>
                            <View
                              style={[
                                styles.imageStatusPill,
                                {
                                  backgroundColor:
                                    block.imageStatus === 'r2'
                                      ? theme.successSoft
                                      : theme.accentPrimarySoft,
                                },
                              ]}
                            >
                              <Gallery
                                size={11}
                                color={
                                  block.imageStatus === 'r2'
                                    ? theme.success
                                    : theme.accentPrimaryLink
                                }
                              />
                              <Text
                                style={[
                                  styles.imageStatusText,
                                  {
                                    color:
                                      block.imageStatus === 'r2'
                                        ? theme.success
                                        : theme.accentPrimaryLink,
                                  },
                                ]}
                              >
                                {statusLabel}
                              </Text>
                            </View>

                            {/* Controles de ancho 45% / 70% / 100% */}
                            <View style={styles.sizeStepsRow}>
                              {IMAGE_WIDTH_STEPS.map((pct) => {
                                const active = imgPct === pct;
                                return (
                                  <Pressable
                                    key={pct}
                                    onPress={() =>
                                      updateBlockAt(index, {
                                        imageWidthPercent: pct,
                                      })
                                    }
                                    style={[
                                      styles.sizeStepBtn,
                                      {
                                        backgroundColor: active
                                          ? theme.accentPrimarySoft
                                          : theme.pillBg,
                                      },
                                    ]}
                                  >
                                    <Text
                                      style={[
                                        styles.sizeStepText,
                                        {
                                          color: active
                                            ? theme.accentPrimaryLink
                                            : theme.textMuted,
                                        },
                                      ]}
                                    >
                                      {pct}%
                                    </Text>
                                  </Pressable>
                                );
                              })}
                              <Pressable
                                onPress={() =>
                                  updateBlockAt(index, {
                                    imageAlign:
                                      imgAlign === 'center' ? 'left' : 'center',
                                  })
                                }
                                style={[
                                  styles.sizeStepBtn,
                                  { backgroundColor: theme.pillBg },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.sizeStepText,
                                    { color: theme.textMuted },
                                  ]}
                                >
                                  {imgAlign === 'center' ? 'Centro' : 'Izq'}
                                </Text>
                              </Pressable>
                            </View>
                          </View>

                          <View style={styles.imageActionsRight}>
                            {isLocalFallback ? (
                              <Pressable
                                onPress={() => void handleRetryUploadToR2(block)}
                                style={[
                                  styles.retryR2Btn,
                                  {
                                    backgroundColor: theme.pillBg,
                                    borderColor: subtleBorder,
                                  },
                                ]}
                              >
                                <CloudUpload size={11} color={theme.textPrimary} />
                                <Text
                                  style={[
                                    styles.retryR2Text,
                                    { color: theme.textPrimary },
                                  ]}
                                >
                                  R2
                                </Text>
                              </Pressable>
                            ) : null}

                            <Pressable
                              onPress={() =>
                                void handlePickAndUploadImageForBlock(
                                  block.id,
                                  'gallery'
                                )
                              }
                              style={[
                                styles.miniToolBtn,
                                { backgroundColor: theme.pillBg },
                              ]}
                            >
                              <GalleryAdd size={12} color={theme.textSecondary} />
                            </Pressable>

                            <Pressable
                              onPress={() => removeBlockAt(index)}
                              style={[
                                styles.miniToolBtn,
                                { backgroundColor: theme.dangerSoft },
                              ]}
                            >
                              <Trash2 size={12} color={theme.danger} />
                            </Pressable>
                          </View>
                        </View>

                        <TextInput
                          value={block.caption ?? block.text ?? ''}
                          onFocus={() => setFocusedBlockId(block.id)}
                          onChangeText={(cap) =>
                            updateBlockAt(index, { caption: cap, text: cap })
                          }
                          placeholder="Pie de foto o nota sobre la imagen..."
                          placeholderTextColor={notePlaceholderColor}
                          style={[
                            styles.captionInput,
                            { color: theme.textSecondary },
                          ]}
                        />
                      </>
                    ) : (
                      <View style={styles.imagePickEmpty}>
                        <Gallery size={22} color={theme.accentPrimaryLink} />
                        <Text
                          style={[
                            styles.imagePickTitle,
                            { color: theme.textPrimary },
                          ]}
                        >
                          Adjuntar imagen comprimida (~80 KB WebP)
                        </Text>
                        <View style={styles.imagePickButtons}>
                          <Pressable
                            onPress={() =>
                              void handlePickAndUploadImageForBlock(
                                block.id,
                                'gallery'
                              )
                            }
                            style={[
                              styles.imagePickBtn,
                              { backgroundColor: theme.accentPrimary },
                            ]}
                          >
                            <GalleryAdd size={14} color="#FFFFFF" />
                            <Text style={styles.imagePickBtnText}>Galería</Text>
                          </Pressable>

                          {Platform.OS !== 'web' ? (
                            <Pressable
                              onPress={() =>
                                void handlePickAndUploadImageForBlock(
                                  block.id,
                                  'camera'
                                )
                              }
                              style={[
                                styles.imagePickBtnOutline,
                                {
                                  backgroundColor: theme.pillBg,
                                  borderColor: subtleBorder,
                                },
                              ]}
                            >
                              <Camera size={14} color={theme.textPrimary} />
                              <Text
                                style={[
                                  styles.imagePickOutlineText,
                                  { color: theme.textPrimary },
                                ]}
                              >
                                Cámara
                              </Text>
                            </Pressable>
                          ) : null}

                          <Pressable
                            onPress={() => removeBlockAt(index)}
                            style={[
                              styles.miniToolBtn,
                              { backgroundColor: theme.dangerSoft },
                            ]}
                          >
                            <Trash2 size={12} color={theme.danger} />
                          </Pressable>
                        </View>
                      </View>
                    )}
                  </View>
                </View>
              );
            }

            if (block.type === 'divider') {
              return (
                <Pressable
                  onPress={() => setFocusedBlockId(block.id)}
                  style={styles.dividerRow}
                >
                  <View
                    style={[styles.dividerLine, { backgroundColor: subtleBorder }]}
                  />
                  {isFocused ? (
                    <Pressable
                      onPress={() => removeBlockAt(index)}
                      hitSlop={8}
                      style={[
                        styles.miniToolBtn,
                        { backgroundColor: theme.dangerSoft },
                      ]}
                    >
                      <Trash2 size={11} color={theme.danger} />
                    </Pressable>
                  ) : null}
                </Pressable>
              );
            }

            if (block.type === 'code') {
              const isCopied = copiedBlockId === block.id;
              return (
                <View
                  style={[
                    styles.codeCard,
                    {
                      backgroundColor: isDark ? '#0D0F13' : '#161920',
                      borderColor: isFocused
                        ? theme.accentPrimaryBorder
                        : theme.glassBorderStrong,
                    },
                  ]}
                >
                  <View style={styles.codeHeader}>
                    <View style={styles.codeHeaderLeft}>
                      <Code size={13} color={theme.accentPrimaryLink} />
                      <TextInput
                        value={block.language ?? 'ts'}
                        onChangeText={(lang) =>
                          updateBlockAt(index, { language: lang })
                        }
                        onFocus={() => setFocusedBlockId(block.id)}
                        placeholder="lang"
                        placeholderTextColor="#7A808D"
                        style={styles.codeLangInput}
                      />
                    </View>

                    <View style={styles.codeHeaderRight}>
                      <Pressable
                        onPress={() => void handleCopyCode(block)}
                        style={[
                          styles.copyCodeBtn,
                          {
                            backgroundColor: isCopied
                              ? 'rgba(52, 211, 153, 0.16)'
                              : 'rgba(255, 255, 255, 0.08)',
                          },
                        ]}
                      >
                        {isCopied ? (
                          <Check size={12} color="#34D399" strokeWidth={2.2} />
                        ) : (
                          <Copy size={12} color="#F5F7FA" />
                        )}
                        <Text
                          style={[
                            styles.copyCodeText,
                            { color: isCopied ? '#34D399' : '#F5F7FA' },
                          ]}
                        >
                          {isCopied ? 'Copiado' : 'Copiar'}
                        </Text>
                      </Pressable>

                      {isFocused ? (
                        <Pressable
                          onPress={() => removeBlockAt(index)}
                          hitSlop={6}
                          style={styles.codeDeleteBtn}
                        >
                          <Trash2 size={12} color="#FA6B6B" />
                        </Pressable>
                      ) : null}
                    </View>
                  </View>

                  <TextInput
                    ref={(el) => {
                      inputRefs.current[block.id] = el;
                    }}
                    value={block.text}
                    onFocus={() => setFocusedBlockId(block.id)}
                    onChangeText={(txt) => {
                      handleTextChange(index, block, txt);
                    }}
                    placeholder="// Escribe código o comandos aquí..."
                    placeholderTextColor="#6E7480"
                    multiline
                    scrollEnabled={Platform.OS === 'web' ? undefined : false}
                    blurOnSubmit={false}
                    textAlignVertical="top"
                    style={[styles.codeInput, { fontFamily: CODE_FONT }]}
                  />
                </View>
              );
            }

            if (block.type === 'callout') {
              const tone = block.tone ?? 'idea';
              const toneColors = getCalloutColors(tone);
              const ToneIcon = CALLOUT_TONE_META[tone].icon;

              return (
                <View
                  style={[
                    styles.calloutCard,
                    {
                      backgroundColor: toneColors.bg,
                      borderColor: toneColors.border,
                    },
                  ]}
                >
                  <Pressable
                    onPress={() =>
                      updateBlockAt(index, { tone: getNextCalloutTone(tone) })
                    }
                    accessibilityLabel="Cambiar estilo de Callout"
                    style={[
                      styles.calloutIconBtn,
                      { backgroundColor: theme.card },
                    ]}
                  >
                    <ToneIcon size={17} color={toneColors.icon} />
                  </Pressable>

                  <View style={styles.calloutBody}>
                    <View style={styles.calloutTop}>
                      <Text
                        style={[styles.calloutToneTag, { color: toneColors.icon }]}
                      >
                        {CALLOUT_TONE_META[tone].label.toUpperCase()}
                      </Text>
                      {isFocused ? (
                        <Pressable
                          onPress={() => removeBlockAt(index)}
                          hitSlop={8}
                        >
                          <Trash2 size={12} color={theme.textMuted} />
                        </Pressable>
                      ) : null}
                    </View>
                    <TextInput
                      ref={(el) => {
                        inputRefs.current[block.id] = el;
                      }}
                      value={block.text}
                      onFocus={() => setFocusedBlockId(block.id)}
                      onChangeText={(txt) => {
                        handleTextChange(index, block, txt);
                      }}
                      placeholder="Idea destacada o recordatorio visual..."
                      placeholderTextColor={notePlaceholderColor}
                      multiline
                      scrollEnabled={Platform.OS === 'web' ? undefined : false}
                      numberOfLines={Platform.OS === 'web' ? 1 : undefined}
                      blurOnSubmit={false}
                      style={[styles.calloutInput, { color: bodyTextColor }]}
                    />
                  </View>
                </View>
              );
            }

            if (block.type === 'checklist') {
              const checked = Boolean(block.checked);
              return (
                <View style={styles.blockWrap}>
                  <View style={styles.checklistRow}>
                    <Pressable
                      onPress={() => updateBlockAt(index, { checked: !checked })}
                      hitSlop={8}
                      style={[
                        styles.checkboxBox,
                        {
                          backgroundColor: checked
                            ? theme.accentPrimary
                            : 'transparent',
                          borderColor: checked
                            ? theme.accentPrimary
                            : theme.glassBorderStrong,
                        },
                      ]}
                    >
                      {checked ? (
                        <Check size={13} color="#FFFFFF" strokeWidth={2.5} />
                      ) : null}
                    </Pressable>

                    <TextInput
                      ref={(el) => {
                        inputRefs.current[block.id] = el;
                      }}
                      value={block.text}
                      onFocus={() => setFocusedBlockId(block.id)}
                      onChangeText={(txt) => {
                        handleTextChange(index, block, txt);
                      }}
                      placeholder="Tarea dentro de esta nota..."
                      placeholderTextColor={notePlaceholderColor}
                      multiline
                      scrollEnabled={Platform.OS === 'web' ? undefined : false}
                      numberOfLines={Platform.OS === 'web' ? 1 : undefined}
                      blurOnSubmit={false}
                      style={[
                        styles.checklistInput,
                        { color: checked ? theme.textMuted : bodyTextColor },
                        checked && styles.strikethroughText,
                      ]}
                    />
                  </View>
                  {renderBlockToolbar()}
                </View>
              );
            }

            const typographyStyle =
              block.type === 'h1'
                ? styles.h1Input
                : block.type === 'h2'
                  ? styles.h2Input
                  : block.type === 'h3'
                    ? styles.h3Input
                    : styles.paragraphInput;

            const placeholderText =
              block.type === 'h1'
                ? 'Título H1'
                : block.type === 'h2'
                  ? 'Subtítulo H2'
                  : block.type === 'h3'
                    ? 'Sección H3'
                    : nested
                      ? 'Escribe aquí o usa /...'
                      : index === 0
                        ? 'Escribe ideas, o presiona "/" para insertar bloques, tablas o vistas...'
                        : 'Escribe o presiona "/" para comandos...';

            const headingRank = getHeadingRank(block.type);
            const isHeading = headingRank !== null;
            const headingStats = isHeading
              ? sectionStatsByIndex.get(index)
              : undefined;
            const isHeadingCollapsed = Boolean(isHeading && block.isCollapsed);

            return (
              <View style={[styles.blockWrap, blockTintStyle]}>
                {isHeading ? (
                  <View style={styles.headingCollapseRow}>
                    <Pressable
                      onPress={() =>
                        updateBlockAt(index, { isCollapsed: !isHeadingCollapsed })
                      }
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={
                        isHeadingCollapsed
                          ? 'Mostrar contenido del título'
                          : 'Esconder contenido del título'
                      }
                      style={({ pressed }) => [
                        styles.headingChevronBtn,
                        {
                          backgroundColor: isHeadingCollapsed
                            ? theme.accentPrimarySoft
                            : isDark
                              ? 'rgba(255, 255, 255, 0.08)'
                              : 'rgba(15, 17, 21, 0.06)',
                          opacity: pressed ? 0.72 : 1,
                        },
                      ]}
                    >
                      {isHeadingCollapsed ? (
                        <ChevronRight
                          size={headingRank === 1 ? 15 : 13}
                          color={theme.accentPrimaryLink}
                          strokeWidth={2.3}
                        />
                      ) : (
                        <ChevronDown
                          size={headingRank === 1 ? 15 : 13}
                          color={theme.textSecondary}
                          strokeWidth={2.2}
                        />
                      )}
                    </Pressable>

                    {block.iconStyle ? (
                      <Pressable
                        onPress={() => setIconPickerBlockId(block.id)}
                        hitSlop={6}
                        accessibilityLabel="Cambiar ícono del título"
                        style={styles.headingIconBtn}
                      >
                        <NotePageIcon
                          iconStyle={block.iconStyle}
                          size={
                            headingRank === 1 ? 22 : headingRank === 2 ? 19 : 16
                          }
                          defaultColor={theme.accentPrimaryLink}
                          rounded={5}
                        />
                      </Pressable>
                    ) : null}

                    <TextInput
                      ref={(el) => {
                        inputRefs.current[block.id] = el;
                      }}
                      value={block.text}
                      onFocus={() => setFocusedBlockId(block.id)}
                      onChangeText={(txt) => {
                        handleTextChange(index, block, txt);
                      }}
                      placeholder={placeholderText}
                      placeholderTextColor={notePlaceholderColor}
                      multiline
                      scrollEnabled={Platform.OS === 'web' ? undefined : false}
                      numberOfLines={Platform.OS === 'web' ? 1 : undefined}
                      blurOnSubmit={false}
                      style={[
                        typographyStyle,
                        styles.headingFlexInput,
                        { color: bodyTextColor },
                      ]}
                    />

                    {isHeadingCollapsed &&
                    headingStats &&
                    headingStats.childCount > 0 ? (
                      <Pressable
                        onPress={() =>
                          updateBlockAt(index, { isCollapsed: false })
                        }
                        style={[
                          styles.collapsedCountPill,
                          {
                            backgroundColor: isDark
                              ? 'rgba(255, 255, 255, 0.09)'
                              : 'rgba(15, 17, 21, 0.07)',
                            borderColor: subtleBorder,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.collapsedCountText,
                            { color: theme.textSecondary },
                          ]}
                        >
                          {headingStats.checklistTotal > 0
                            ? `✓ ${headingStats.checklistDone}/${headingStats.checklistTotal}`
                            : `${headingStats.childCount} ${headingStats.childCount === 1 ? 'bloque' : 'bloques'}`}
                          {headingStats.checklistTotal > 0 &&
                          headingStats.childCount > headingStats.checklistTotal
                            ? ` · +${headingStats.childCount - headingStats.checklistTotal}`
                            : ''}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : (
                  <TextInput
                    ref={(el) => {
                      inputRefs.current[block.id] = el;
                    }}
                    value={block.text}
                    onFocus={() => setFocusedBlockId(block.id)}
                    onChangeText={(txt) => {
                      handleTextChange(index, block, txt);
                    }}
                    placeholder={placeholderText}
                    placeholderTextColor={notePlaceholderColor}
                    multiline
                    scrollEnabled={Platform.OS === 'web' ? undefined : false}
                    numberOfLines={Platform.OS === 'web' ? 1 : undefined}
                    blurOnSubmit={false}
                    style={[typographyStyle, { color: bodyTextColor }]}
                  />
                )}

                {/* Menú Slash Categorizado estilo Notion (con ScrollView contenido) */}
                {showSlashMenu ? (
                  <View
                    style={[
                      styles.slashMenu,
                      shadows.floatingDock,
                      {
                        backgroundColor: isDark ? '#161922' : '#FFFFFF',
                        borderColor: isDark
                          ? 'rgba(255, 255, 255, 0.12)'
                          : 'rgba(15, 17, 21, 0.11)',
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.slashMenuHeader,
                        { borderBottomColor: subtleBorder },
                      ]}
                    >
                      <Text
                        style={[
                          styles.slashHeaderLabel,
                          { color: theme.textSecondary },
                        ]}
                        numberOfLines={1}
                      >
                        {slashQuery
                          ? `Filtrando "/${slashQuery}"`
                          : 'Insertar bloque'}
                      </Text>
                      <View style={styles.slashHeaderRight}>
                        {Platform.OS === 'web' ? (
                          <Text
                            style={[
                              styles.slashKbdHint,
                              { color: theme.textMuted },
                            ]}
                          >
                            ↑↓ · Enter · ESC
                          </Text>
                        ) : null}
                        <Pressable
                          onPress={() => updateBlockAt(index, { text: '' })}
                          hitSlop={6}
                          accessibilityLabel="Cerrar menú de comandos"
                          style={[
                            styles.slashCloseBtn,
                            { backgroundColor: theme.pillBg },
                          ]}
                        >
                          <X size={12} color={theme.textMuted} strokeWidth={2.2} />
                        </Pressable>
                      </View>
                    </View>

                    {slashCommands.length === 0 ? (
                      <View style={styles.slashEmptyWrap}>
                        <Text
                          style={[
                            styles.slashEmptyText,
                            { color: theme.textMuted },
                          ]}
                        >
                          Sin bloques para "/{slashQuery}".
                        </Text>
                      </View>
                    ) : (
                      <ScrollView
                        style={[styles.slashMenuScroll, webVerticalScrollStyle]}
                        contentContainerStyle={styles.slashMenuScrollContent}
                        nestedScrollEnabled
                        keyboardShouldPersistTaps="handled"
                        showsVerticalScrollIndicator={Platform.OS === 'web'}
                      >
                        {SLASH_COMMAND_CATEGORIES.map((cat) => {
                          const items = slashCommands.filter(
                            (c) => c.category === cat.id
                          );
                          if (items.length === 0) return null;
                          return (
                            <View key={cat.id} style={styles.slashCategoryGroup}>
                              <Text
                                style={[
                                  styles.slashMenuTitle,
                                  { color: theme.textMuted },
                                ]}
                              >
                                {cat.label.toUpperCase()}
                              </Text>
                              {items.map((cmd) => {
                                const flatIdx = slashCommands.indexOf(cmd);
                                const isHighlighted = flatIdx === slashHighlightIdx;
                                return (
                                  <Pressable
                                    key={cmd.id}
                                    onPress={() => handleSlashSelect(index, cmd)}
                                    onHoverIn={
                                      Platform.OS === 'web'
                                        ? () => setSlashHighlightIdx(flatIdx)
                                        : undefined
                                    }
                                    style={({ pressed }) => [
                                      styles.slashMenuItem,
                                      (isHighlighted || pressed) && {
                                        backgroundColor: isDark
                                          ? 'rgba(255, 255, 255, 0.07)'
                                          : 'rgba(15, 17, 21, 0.05)',
                                      },
                                    ]}
                                  >
                                    <View
                                      style={[
                                        styles.slashIconTile,
                                        {
                                          backgroundColor: isHighlighted
                                            ? theme.accentPrimarySoft
                                            : isDark
                                              ? 'rgba(255, 255, 255, 0.05)'
                                              : 'rgba(15, 17, 21, 0.045)',
                                          borderColor: isHighlighted
                                            ? theme.accentPrimaryBorder
                                            : subtleBorder,
                                        },
                                      ]}
                                    >
                                      {renderSlashBadgeIcon(cmd, isHighlighted)}
                                    </View>
                                    <View style={styles.slashTextCol}>
                                      <Text
                                        style={[
                                          styles.slashMenuLabel,
                                          { color: theme.textPrimary },
                                        ]}
                                        numberOfLines={1}
                                      >
                                        {cmd.label}
                                      </Text>
                                      <Text
                                        style={[
                                          styles.slashMenuHint,
                                          { color: theme.textMuted },
                                        ]}
                                        numberOfLines={1}
                                      >
                                        {cmd.hint}
                                      </Text>
                                    </View>
                                    <View
                                      style={[
                                        styles.slashShortcutPill,
                                        {
                                          backgroundColor: isDark
                                            ? 'rgba(255, 255, 255, 0.06)'
                                            : 'rgba(15, 17, 21, 0.05)',
                                        },
                                      ]}
                                    >
                                      <Text
                                        style={[
                                          styles.slashMenuCmd,
                                          {
                                            color: isHighlighted
                                              ? theme.accentPrimaryLink
                                              : theme.textMuted,
                                          },
                                        ]}
                                      >
                                        {cmd.slash}
                                      </Text>
                                    </View>
                                  </Pressable>
                                );
                              })}
                            </View>
                          );
                        })}
                      </ScrollView>
                    )}
                  </View>
                ) : null}

                {/* Menú [[Página]] Autocompletado */}
                {showWikiLinkMenu ? (
                  <View
                    style={[
                      styles.slashMenu,
                      shadows.floatingDock,
                      {
                        backgroundColor: isDark ? '#161922' : '#FFFFFF',
                        borderColor: isDark
                          ? 'rgba(255, 255, 255, 0.12)'
                          : 'rgba(15, 17, 21, 0.11)',
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.slashMenuHeader,
                        { borderBottomColor: subtleBorder },
                      ]}
                    >
                      <Text
                        style={[
                          styles.slashHeaderLabel,
                          { color: theme.textSecondary },
                        ]}
                      >
                        Enlazar página
                      </Text>
                      <Pressable
                        onPress={() => updateBlockAt(index, { text: '' })}
                        hitSlop={6}
                        style={[
                          styles.slashCloseBtn,
                          { backgroundColor: theme.pillBg },
                        ]}
                      >
                        <X size={12} color={theme.textMuted} strokeWidth={2.2} />
                      </Pressable>
                    </View>
                    <ScrollView
                      style={[styles.slashMenuScroll, webVerticalScrollStyle]}
                      contentContainerStyle={styles.slashMenuScrollContent}
                      nestedScrollEnabled
                      keyboardShouldPersistTaps="handled"
                    >
                      {wikiCandidates.map((p) => (
                        <Pressable
                          key={p.id}
                          onPress={() =>
                            handleConvertParagraphToPageLink(index, p)
                          }
                          style={({ pressed }) => [
                            styles.slashMenuItem,
                            pressed && { backgroundColor: theme.hoverBg },
                          ]}
                        >
                          <View
                            style={[
                              styles.slashIconTile,
                              {
                                backgroundColor: theme.pillBg,
                                borderColor: subtleBorder,
                              },
                            ]}
                          >
                            <NotePageIcon
                              page={p}
                              size={15}
                              defaultColor={theme.textSecondary}
                            />
                          </View>
                          <Text
                            style={[
                              styles.slashMenuLabel,
                              { color: theme.textPrimary, flex: 1 },
                            ]}
                            numberOfLines={1}
                          >
                            {getNoteDisplayTitle(p)}
                          </Text>
                        </Pressable>
                      ))}
                      {onCreateSubpageInline ? (
                        <Pressable
                          onPress={() => {
                            const created = onCreateSubpageInline(
                              wikiQuery || 'Nueva Subpágina'
                            );
                            if (created) {
                              handleConvertParagraphToPageLink(index, created);
                            }
                          }}
                          style={({ pressed }) => [
                            styles.slashMenuItem,
                            pressed && { backgroundColor: theme.hoverBg },
                          ]}
                        >
                          <View
                            style={[
                              styles.slashIconTile,
                              {
                                backgroundColor: theme.accentPrimarySoft,
                                borderColor: theme.accentPrimaryBorder,
                              },
                            ]}
                          >
                            <DocumentAdd size={15} color={theme.accentPrimaryLink} />
                          </View>
                          <Text
                            style={[
                              styles.slashMenuLabel,
                              { color: theme.accentPrimaryLink, flex: 1 },
                            ]}
                          >
                            Crear subpágina{' '}
                            {wikiQuery ? `"${wikiQuery}"` : 'nueva'}
                          </Text>
                        </Pressable>
                      ) : null}
                    </ScrollView>
                  </View>
                ) : null}

                {renderBlockToolbar()}
              </View>
            );
          };

          const content = renderInnerBlock();
          const supportsSwipe =
            Platform.OS !== 'web' &&
            (block.type === 'paragraph' || block.type === 'checklist');
          const swipeEnabled = supportsSwipe && block.text.trim().length > 0;

          if (!supportsSwipe) {
            return (
              <View key={block.id} style={styles.blockRowShell}>
                {content}
              </View>
            );
          }

          return (
            <Swipeable
              key={block.id}
              ref={(el) => {
                swipeableRefs.current[block.id] = el;
              }}
              enabled={swipeEnabled}
              overshootLeft={false}
              leftThreshold={48}
              onSwipeableOpen={(direction) => {
                if (direction === 'left') {
                  onPromoteBlockToTask(block);
                  swipeableRefs.current[block.id]?.close();
                }
              }}
              renderLeftActions={
                swipeEnabled
                  ? () => (
                      <View
                        style={[
                          styles.swipeHoyAction,
                          { backgroundColor: theme.accentPrimary },
                        ]}
                      >
                        <ListCheck size={16} color="#FFFFFF" />
                        <Text style={styles.swipeHoyText}>Enviar a Hoy</Text>
                        <ArrowRight size={14} color="#FFFFFF" strokeWidth={2.2} />
                      </View>
                    )
                  : undefined
              }
            >
              <View
                style={[
                  styles.blockRowShell,
                  { backgroundColor: theme.card },
                ]}
              >
                {content}
              </View>
            </Swipeable>
          );
        })}
      </View>

      {/* Barra inferior rápida + Bloque (solo en editor raíz) */}
      {!nested ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[
            styles.addBarRow,
            { borderTopColor: subtleBorder },
          ]}
        >
          <View style={styles.addBarPrefix}>
            <Plus size={12} color={theme.accentPrimaryLink} strokeWidth={2.2} />
            <Text style={[styles.addBarLabel, { color: theme.textMuted }]}>
              Insertar:
            </Text>
          </View>
          {quickCommands.map((cmd) => (
            <Pressable
              key={cmd.id}
              onPress={() => {
                const targetIdx =
                  activeBlockIndex >= 0 ? activeBlockIndex : blocks.length - 1;
                if (cmd.type === 'image') {
                  void handleInsertImageAfter(targetIdx, 'gallery');
                } else {
                  insertCommandAfter(targetIdx, cmd);
                }
              }}
              style={({ pressed }) => [
                styles.addBarChip,
                {
                  backgroundColor: theme.pillBg,
                  borderColor: subtleBorder,
                  opacity: pressed ? 0.78 : 1,
                },
              ]}
            >
              {cmd.type === 'divider' ? (
                <Minus size={11} color={theme.textSecondary} strokeWidth={2} />
              ) : cmd.type === 'image' || cmd.type === 'gallery' ? (
                <GalleryAdd size={11} color={theme.accentPrimaryLink} />
              ) : null}
              <Text style={[styles.addBarChipText, { color: theme.textPrimary }]}>
                {cmd.label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      {/* Selector de Ícono para Títulos (H1 / H2 / H3) y Desplegables */}
      {(() => {
        const iconTargetBlock = iconPickerBlockId
          ? blocks.find((b) => b.id === iconPickerBlockId) ?? null
          : null;
        return (
          <NoteIconPickerModal
            visible={Boolean(iconTargetBlock)}
            title="Icono del título"
            currentIcon={
              iconTargetBlock?.iconStyle?.kind === 'vector'
                ? iconTargetBlock.iconStyle.value
                : 'FileText'
            }
            currentIconStyle={iconTargetBlock?.iconStyle ?? null}
            onSelectIcon={(iconName) => {
              if (!iconTargetBlock) return;
              updateBlockById(iconTargetBlock.id, {
                iconStyle: { kind: 'vector', value: iconName },
              });
            }}
            onSelectIconStyle={(style) => {
              if (!iconTargetBlock) return;
              updateBlockById(iconTargetBlock.id, { iconStyle: style });
            }}
            onRemoveIcon={
              iconTargetBlock?.iconStyle
                ? () =>
                    updateBlockById(iconTargetBlock.id, { iconStyle: null })
                : undefined
            }
            onClose={() => setIconPickerBlockId(null)}
          />
        );
      })()}

      {/* Visor Lightbox de Imagen a pantalla completa */}
      <Modal
        visible={Boolean(lightboxBlock?.imageUrl)}
        transparent
        animationType="fade"
        onRequestClose={() => setLightboxBlock(null)}
      >
        <Pressable
          style={[styles.lightboxBackdrop, webModalBackdropSafeStyle]}
          onPress={() => setLightboxBlock(null)}
        >
          <Pressable
            style={[styles.lightboxInner, shadows.floatingDock]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.lightboxTopBar}>
              <Text style={styles.lightboxMeta}>
                {lightboxBlock?.imageStatus === 'r2'
                  ? 'Cloudflare R2'
                  : 'Copia Local'}
                {lightboxBlock?.imageSizeKb
                  ? ` · ${lightboxBlock.imageSizeKb} KB WebP`
                  : ''}
              </Text>
              <Pressable
                onPress={() => setLightboxBlock(null)}
                style={styles.lightboxCloseBtn}
              >
                <X size={18} color="#FFFFFF" strokeWidth={2.2} />
              </Pressable>
            </View>
            {lightboxBlock?.imageUrl ? (
              <Image
                source={{ uri: lightboxBlock.imageUrl }}
                style={styles.lightboxImage}
                resizeMode="contain"
              />
            ) : null}
            {lightboxBlock?.caption ? (
              <Text style={styles.lightboxCaption}>{lightboxBlock.caption}</Text>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  containerNested: {
    gap: 6,
  },
  hintsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    paddingVertical: 2,
  },
  collapseAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  collapseAllText: {
    fontSize: 11,
    fontWeight: '600',
  },
  hintText: {
    flex: 1,
    minWidth: 200,
    fontSize: 11.5,
    lineHeight: 16,
  },
  headingCollapseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  headingIconBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  headingIconToolPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  headingIconToolText: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  headingChevronBtn: {
    width: 26,
    height: 26,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  headingFlexInput: {
    flex: 1,
    minWidth: 0,
  },
  collapsedCountPill: {
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: radii.pill,
    borderWidth: 1,
    flexShrink: 0,
  },
  collapsedCountText: {
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  hintCode: {
    fontWeight: '700',
  },
  blocksList: {
    gap: 8,
  },
  blockRowShell: {
    borderRadius: radii.md,
  },
  blockWrap: {
    gap: 4,
    paddingVertical: 2,
  },
  h1Input: {
    minWidth: 0,
    fontSize: 24,
    lineHeight: 31,
    paddingVertical: 4,
    ...typography.docTitle,
  },
  h2Input: {
    minWidth: 0,
    fontSize: 19,
    lineHeight: 26,
    paddingVertical: 3,
    ...typography.heading2,
  },
  h3Input: {
    minWidth: 0,
    fontSize: Platform.OS === 'web' ? 16.5 : 15.5,
    lineHeight: 22,
    paddingVertical: 2,
    ...typography.heading3,
  },
  paragraphInput: {
    minWidth: 0,
    fontSize: Platform.OS === 'web' ? 15.5 : 15,
    lineHeight: 24,
    paddingVertical: 3,
    ...typography.body,
  },
  quoteBox: {
    borderLeftWidth: 3,
    paddingLeft: 13,
    paddingVertical: 3,
  },
  quoteInput: {
    minWidth: 0,
    fontSize: Platform.OS === 'web' ? 15.5 : 15,
    lineHeight: 23,
    fontStyle: 'italic',
  },
  toggleBox: {
    gap: 6,
    paddingVertical: 2,
  },
  toggleHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  toggleChevronBtn: {
    width: 22,
    height: 22,
    borderRadius: 6,
    marginTop: 2,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  toggleTitleInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '600',
    paddingVertical: 1,
  },
  toggleChildrenWrap: {
    marginLeft: 10,
    paddingLeft: 14,
    borderLeftWidth: 1.5,
    paddingVertical: 2,
  },
  columnsShell: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    gap: 8,
  },
  columnsHeaderBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  columnsTag: {
    fontSize: 11,
    fontWeight: '600',
  },
  columnsHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  colSwitchBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: radii.pill,
  },
  colSwitchText: {
    fontSize: 11,
    fontWeight: '600',
  },
  columnsGrid: {
    gap: 10,
  },
  columnsGridRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  columnPane: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    gap: 6,
  },
  columnPaneWide: {
    flex: 1,
    minWidth: 0,
  },
  colAddBlockBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingTop: 4,
  },
  colAddBlockText: {
    fontSize: 11,
    fontWeight: '500',
  },
  checklistRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 3,
  },
  checkboxBox: {
    width: 20,
    height: 20,
    marginTop: 2,
    borderRadius: 6,
    borderCurve: 'continuous',
    borderWidth: 1.6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checklistInput: {
    flex: 1,
    minWidth: 0,
    fontSize: Platform.OS === 'web' ? 15.5 : 15,
    lineHeight: 23,
    paddingVertical: 0,
    ...typography.body,
  },
  strikethroughText: {
    textDecorationLine: 'line-through',
  },
  calloutCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  calloutIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calloutBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  calloutTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  calloutToneTag: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  calloutInput: {
    minWidth: 0,
    fontSize: Platform.OS === 'web' ? 15 : 14,
    lineHeight: 21,
    paddingVertical: 2,
    ...typography.bodyMedium,
  },
  codeCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  codeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  codeHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  codeLangInput: {
    color: '#949AA6',
    fontSize: Platform.OS === 'web' ? 13 : 11,
    fontWeight: '700',
    minWidth: 46,
    paddingVertical: 0,
  },
  codeHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  copyCodeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  copyCodeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  codeDeleteBtn: {
    padding: 4,
  },
  codeInput: {
    minWidth: 0,
    color: '#F5F7FA',
    fontSize: Platform.OS === 'web' ? 13.5 : 13,
    lineHeight: 20,
    minHeight: 54,
    paddingVertical: 2,
  },
  imageOuterAlign: {
    width: '100%',
  },
  imageCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 9,
    gap: 8,
  },
  imagePreviewWrap: {
    width: '100%',
    borderRadius: 9,
    overflow: 'hidden',
  },
  imagePreview: {
    width: '100%',
    height: 240,
    borderRadius: 9,
  },
  imageFooterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  imageLeftPills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  sizeStepsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  sizeStepBtn: {
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
  },
  sizeStepText: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  imageStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: radii.pill,
  },
  imageStatusText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  imageActionsRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  retryR2Btn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  retryR2Text: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  captionInput: {
    minWidth: 0,
    fontSize: Platform.OS === 'web' ? 13 : 12,
    paddingVertical: 2,
    ...typography.caption,
  },
  imagePickEmpty: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  imagePickTitle: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  imagePickButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  imagePickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: radii.pill,
  },
  imagePickBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  imagePickBtnOutline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  imagePickOutlineText: {
    fontSize: 12,
    fontWeight: '600',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 10,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  blockToolbarRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    paddingTop: 2,
  },
  colorDotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  colorDotBtn: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.5,
  },
  linkedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  linkedPillText: {
    fontSize: 10,
    fontWeight: '700',
  },
  sendTodayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  sendTodayText: {
    fontSize: 10,
    fontWeight: '700',
  },
  blockOrderBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginLeft: 'auto',
  },
  miniToolBtn: {
    width: 24,
    height: 24,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slashMenu: {
    width: '100%',
    maxWidth: 410,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 14,
    overflow: 'hidden',
    marginTop: 6,
    marginBottom: 8,
  },
  slashMenuHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  slashHeaderLabel: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
    minWidth: 0,
  },
  slashHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  slashKbdHint: {
    fontSize: 10.5,
    fontWeight: '500',
  },
  slashCloseBtn: {
    width: 22,
    height: 22,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slashMenuScroll: {
    maxHeight: 310,
  },
  slashMenuScrollContent: {
    padding: 6,
    gap: 10,
  },
  slashEmptyWrap: {
    paddingVertical: 18,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  slashEmptyText: {
    fontSize: 12.5,
  },
  slashCategoryGroup: {
    gap: 2,
  },
  slashMenuTitle: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.7,
    paddingHorizontal: 8,
    paddingTop: 2,
    paddingBottom: 4,
  },
  slashMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 8,
    paddingVertical: 7,
    borderRadius: 9,
  },
  slashIconTile: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  slashGlyphText: {
    fontSize: 14,
    fontWeight: '700',
  },
  slashGlyphHeading: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  slashGlyphQuote: {
    fontSize: 20,
    fontWeight: '800',
    lineHeight: 22,
    marginTop: 4,
  },
  slashTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  slashShortcutPill: {
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
    flexShrink: 0,
  },
  slashMenuCmd: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  slashMenuLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  slashMenuHint: {
    fontSize: 11,
  },
  swipeHoyAction: {
    borderRadius: radii.md,
    paddingHorizontal: 14,
    marginRight: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  swipeHoyText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  addBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
  },
  addBarPrefix: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginRight: 2,
  },
  addBarLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  addBarChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  addBarChipText: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.88)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  lightboxInner: {
    width: '100%',
    maxWidth: 880,
    gap: spacing.sm,
  },
  lightboxTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  lightboxMeta: {
    color: '#D4D7DF',
    fontSize: 12,
    fontWeight: '600',
  },
  lightboxCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lightboxImage: {
    width: '100%',
    height: 480,
    borderRadius: radii.md,
  },
  lightboxCaption: {
    color: '#F5F7FA',
    fontSize: 13,
    textAlign: 'center',
  },
});

export default NoteBlockEditor;
