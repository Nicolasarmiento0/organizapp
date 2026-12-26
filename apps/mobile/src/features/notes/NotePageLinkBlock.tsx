import React, { useMemo, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { NotePageRecord } from '@organiza/shared/schema';
import {
  ArrowRight,
  DocumentAdd,
  Link,
  Lock,
  Search,
  Trash2,
} from '../../components/icons';
import { radii } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import { NotePageIcon } from './NotePageIcon';
import { isNotePinLocked } from './notePinLock';
import { getNoteDisplayTitle } from './noteTree';

export interface NotePageLinkBlockProps {
  linkedPageId?: string | null;
  linkedPageTitle?: string;
  allPages: NotePageRecord[];
  currentPageId?: string | null;
  isFocused: boolean;
  onFocus: () => void;
  onSelectLinkedPage: (page: NotePageRecord) => void;
  onCreateAndLinkSubpage: (title: string) => void;
  onNavigateToPage: (pageId: string) => void;
  onRemoveBlock: () => void;
}

export const NotePageLinkBlock: React.FC<NotePageLinkBlockProps> = ({
  linkedPageId,
  linkedPageTitle,
  allPages,
  currentPageId,
  isFocused,
  onFocus,
  onSelectLinkedPage,
  onCreateAndLinkSubpage,
  onNavigateToPage,
  onRemoveBlock,
}) => {
  const { theme, isDark } = useTheme();
  const [query, setQuery] = useState('');
  const [picking, setPicking] = useState(!linkedPageId);

  const subtleBorder = isDark
    ? 'rgba(255, 255, 255, 0.08)'
    : 'rgba(15, 17, 21, 0.08)';

  const targetPage = useMemo(
    () => (linkedPageId ? allPages.find((p) => p.id === linkedPageId) ?? null : null),
    [allPages, linkedPageId]
  );

  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allPages
      .filter((p) => p.id !== currentPageId)
      .filter((p) => !q || getNoteDisplayTitle(p).toLowerCase().includes(q))
      .slice(0, 6);
  }, [allPages, currentPageId, query]);

  if (targetPage && !picking) {
    const isLocked = isNotePinLocked(targetPage);
    return (
      <Pressable
        onPress={() => onNavigateToPage(targetPage.id)}
        style={({ pressed }) => [
          styles.linkedCard,
          {
            backgroundColor: isDark
              ? 'rgba(255,255,255,0.03)'
              : 'rgba(15,17,21,0.025)',
            borderColor: isFocused ? theme.accentPrimaryBorder : subtleBorder,
            opacity: pressed ? 0.84 : 1,
          },
        ]}
      >
        <NotePageIcon
          page={targetPage}
          size={17}
          defaultColor={theme.textPrimary}
        />
        <Text
          style={[styles.linkedTitle, { color: theme.textPrimary }]}
          numberOfLines={1}
        >
          {getNoteDisplayTitle(targetPage)}
        </Text>
        {isLocked ? <Lock size={12} color={theme.textMuted} /> : null}
        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            onFocus();
            setPicking(true);
          }}
          hitSlop={6}
          style={[styles.miniPill, { backgroundColor: theme.pillBg }]}
        >
          <Text style={[styles.miniPillText, { color: theme.textMuted }]}>
            Cambiar
          </Text>
        </Pressable>
        <ArrowRight size={14} color={theme.textMuted} strokeWidth={2} />
      </Pressable>
    );
  }

  return (
    <View
      style={[
        styles.pickerBox,
        {
          backgroundColor: theme.cardElevated,
          borderColor: subtleBorder,
        },
      ]}
    >
      <View style={styles.pickerHeader}>
        <View style={styles.pickerTitleRow}>
          <Link size={13} color={theme.accentPrimaryLink} strokeWidth={2} />
          <Text style={[styles.pickerTitle, { color: theme.textSecondary }]}>
            Enlazar página o crear subpágina
          </Text>
        </View>
        <Pressable onPress={onRemoveBlock} hitSlop={6}>
          <Trash2 size={12} color={theme.danger} />
        </Pressable>
      </View>

      <View
        style={[
          styles.searchRow,
          { backgroundColor: theme.inputBg, borderColor: subtleBorder },
        ]}
      >
        <Search size={13} color={theme.textMuted} strokeWidth={2} />
        <TextInput
          value={query}
          onFocus={onFocus}
          onChangeText={setQuery}
          placeholder={linkedPageTitle || 'Buscar página o escribir nombre nuevo...'}
          placeholderTextColor={theme.textMuted}
          style={[styles.searchInput, { color: theme.textPrimary }]}
        />
      </View>

      <View style={styles.candidatesList}>
        {candidates.map((p) => (
          <Pressable
            key={p.id}
            onPress={() => {
              onSelectLinkedPage(p);
              setPicking(false);
            }}
            style={({ pressed }) => [
              styles.candidateRow,
              pressed && { backgroundColor: theme.hoverBg },
            ]}
          >
            <NotePageIcon page={p} size={15} defaultColor={theme.textSecondary} />
            <Text
              style={[styles.candidateTitle, { color: theme.textPrimary }]}
              numberOfLines={1}
            >
              {getNoteDisplayTitle(p)}
            </Text>
          </Pressable>
        ))}

        <Pressable
          onPress={() => {
            onCreateAndLinkSubpage(query.trim() || 'Nueva Subpágina');
            setPicking(false);
          }}
          style={[
            styles.createSubRow,
            {
              backgroundColor: theme.accentPrimarySoft,
              borderColor: theme.accentPrimaryBorder,
            },
          ]}
        >
          <DocumentAdd size={14} color={theme.accentPrimaryLink} />
          <Text
            style={[styles.createSubText, { color: theme.accentPrimaryLink }]}
            numberOfLines={1}
          >
            Crear subpágina {query.trim() ? `"${query.trim()}"` : 'aquí'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  linkedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  linkedTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  miniPill: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  miniPillText: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  pickerBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 11,
    gap: 8,
  },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pickerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pickerTitle: {
    fontSize: 12,
    fontWeight: '600',
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    minWidth: 0,
  },
  candidatesList: {
    gap: 4,
  },
  candidateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 8,
  },
  candidateTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
  },
  createSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 9,
    borderWidth: 1,
    marginTop: 2,
  },
  createSubText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
});

export default NotePageLinkBlock;
