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
  Camera,
  Check,
  Checklist,
  ChevronDown,
  ChevronRight,
  CloudUpload,
  Code,
  Copy,
  DangerTriangle,
  DocumentAdd,
  Gallery,
  GalleryAdd,
  InfoCircle,
  Lightbulb,
  Link,
  ListCheck,
  Minus,
  Plus,
  Target,
  Trash2,
  X,
} from '../../components/icons';
import { radii, shadows, spacing, typography } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import { webModalBackdropSafeStyle } from '../../utils/webSafeArea';
import {
  pickAndCompressImage,
  uploadCompressedImageToR2,
} from '../../services/mediaUpload';
import { copyTextToClipboard } from '../../utils/clipboard';
import type { DatabaseRow } from './database/noteDatabaseTypes';
import { NoteDatabaseBlock } from './database/NoteDatabaseBlock';
import {
  createBlock,
  createBlockFromSlashCommand,
  detectLiveMarkdownShortcut,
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
  const [copiedBlockId, setCopiedBlockId] = useState<string | null>(null);
  const [lightboxBlock, setLightboxBlock] = useState<NoteBlock | null>(null);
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
    const next = [
      ...blocks.slice(0, index + 1),
      created,
      ...blocks.slice(index + 1),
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
    const next = [
      ...current.slice(0, index + 1),
      imgBlock,
      ...current.slice(index + 1),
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

  const quickCommands = useMemo(() => {
    const byId = new Map(SLASH_BLOCK_COMMANDS.map((c) => [c.id, c]));
    return QUICK_ADD_COMMAND_IDS.map((id) => byId.get(id)).filter(
      (c): c is SlashBlockCommand => Boolean(c)
    );
  }, []);

  return (
    <View ref={editorContainerRef} style={[styles.container, nested && styles.containerNested]}>
      {/* Pista discreta de comandos (solo en editor raíz) */}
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
        </View>
      ) : null}

      {/* Lista de bloques */}
      <View style={styles.blocksList}>
        {blocks.map((block, index) => {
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

            return (
              <View style={[styles.blockWrap, blockTintStyle]}>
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

                {/* Menú Slash Categorizado estilo Notion */}
                {showSlashMenu && slashCommands.length > 0 ? (
                  <View
                    style={[
                      styles.slashMenu,
                      {
                        backgroundColor: theme.cardElevated,
                        borderColor: theme.glassBorderStrong,
                      },
                    ]}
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
                          {items.map((cmd) => (
                            <Pressable
                              key={cmd.id}
                              onPress={() => handleSlashSelect(index, cmd)}
                              style={({ pressed }) => [
                                styles.slashMenuItem,
                                pressed && { backgroundColor: theme.hoverBg },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.slashMenuCmd,
                                  { color: theme.accentPrimaryLink },
                                ]}
                              >
                                {cmd.slash}
                              </Text>
                              <Text
                                style={[
                                  styles.slashMenuLabel,
                                  { color: theme.textPrimary },
                                ]}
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
                            </Pressable>
                          ))}
                        </View>
                      );
                    })}
                  </View>
                ) : null}

                {/* Menú [[Página]] Autocompletado */}
                {showWikiLinkMenu ? (
                  <View
                    style={[
                      styles.slashMenu,
                      {
                        backgroundColor: theme.cardElevated,
                        borderColor: theme.glassBorderStrong,
                      },
                    ]}
                  >
                    <Text
                      style={[styles.slashMenuTitle, { color: theme.textMuted }]}
                    >
                      ENLAZAR PÁGINA
                    </Text>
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
                        <NotePageIcon
                          page={p}
                          size={15}
                          defaultColor={theme.textSecondary}
                        />
                        <Text
                          style={[
                            styles.slashMenuLabel,
                            { color: theme.textPrimary },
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
                        <DocumentAdd size={15} color={theme.accentPrimaryLink} />
                        <Text
                          style={[
                            styles.slashMenuLabel,
                            { color: theme.accentPrimaryLink },
                          ]}
                        >
                          Crear subpágina{' '}
                          {wikiQuery ? `"${wikiQuery}"` : 'nueva'}
                        </Text>
                      </Pressable>
                    ) : null}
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
    paddingVertical: 2,
  },
  hintText: {
    fontSize: 11.5,
    lineHeight: 16,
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
    borderWidth: 1,
    borderRadius: 12,
    padding: 8,
    gap: 8,
    marginTop: 4,
    maxHeight: 340,
  },
  slashCategoryGroup: {
    gap: 2,
  },
  slashMenuTitle: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.8,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  slashMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 6.5,
    borderRadius: 8,
  },
  slashMenuCmd: {
    fontSize: 11,
    fontWeight: '700',
    width: 82,
  },
  slashMenuLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    flex: 1,
  },
  slashMenuHint: {
    fontSize: 11,
    maxWidth: 180,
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
