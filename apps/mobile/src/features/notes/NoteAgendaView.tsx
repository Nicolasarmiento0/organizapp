import React, { useMemo } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  ArrowUpRight,
  Calendar,
  DocumentAdd,
  GraduationCap,
} from '../../components/icons';
import { fontFamilies, radii, spacing } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import type { NotesUpcomingEventItem } from './noteUpcomingEvents';

export interface NoteAgendaViewProps {
  upcomingEvents: NotesUpcomingEventItem[];
  onCreateNoteForEvent: (event: NotesUpcomingEventItem) => void;
  onOpenCalendarTab: () => void;
  onOpenRemindersTab: () => void;
}

export const NoteAgendaView: React.FC<NoteAgendaViewProps> = ({
  upcomingEvents,
  onCreateNoteForEvent,
  onOpenCalendarTab,
  onOpenRemindersTab,
}) => {
  const { theme, isDark } = useTheme();
  const subtleBorder = isDark
    ? 'rgba(255, 255, 255, 0.08)'
    : 'rgba(15, 17, 21, 0.08)';
  const cardBg = isDark ? '#15181F' : '#FFFFFF';

  const grouped = useMemo(() => {
    const map = new Map<string, { label: string; items: NotesUpcomingEventItem[] }>();
    for (const ev of upcomingEvents) {
      const existing = map.get(ev.dateKey);
      if (existing) {
        existing.items.push(ev);
      } else {
        map.set(ev.dateKey, { label: ev.rawDateLabel, items: [ev] });
      }
    }
    return Array.from(map.entries()).map(([dateKey, data]) => ({
      dateKey,
      ...data,
    }));
  }, [upcomingEvents]);

  return (
    <View style={styles.root}>
      <View style={styles.headerRow}>
        <View style={styles.titleCol}>
          <View style={styles.titleRow}>
            <Calendar size={22} color="#EA580C" />
            <Text style={[styles.title, { color: theme.textPrimary }]}>
              Próximos eventos
            </Text>
          </View>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>
            Conectado en vivo a tu Calendario y Evaluaciones de Universidad (próximos 14 días)
          </Text>
        </View>

        <View style={styles.headerActions}>
          <Pressable
            onPress={onOpenCalendarTab}
            style={[
              styles.linkBtn,
              { backgroundColor: cardBg, borderColor: subtleBorder },
            ]}
          >
            <Calendar size={13} color={theme.textSecondary} />
            <Text style={[styles.linkBtnText, { color: theme.textPrimary }]}>
              Calendario
            </Text>
            <ArrowUpRight size={12} color={theme.textMuted} strokeWidth={2} />
          </Pressable>

          <Pressable
            onPress={onOpenRemindersTab}
            style={[
              styles.linkBtn,
              { backgroundColor: cardBg, borderColor: subtleBorder },
            ]}
          >
            <GraduationCap size={13} color="#EA580C" />
            <Text style={[styles.linkBtnText, { color: theme.textPrimary }]}>
              Universidad
            </Text>
            <ArrowUpRight size={12} color={theme.textMuted} strokeWidth={2} />
          </Pressable>
        </View>
      </View>

      {grouped.length === 0 ? (
        <View
          style={[
            styles.emptyCard,
            { backgroundColor: cardBg, borderColor: subtleBorder },
          ]}
        >
          <Calendar size={26} color={theme.textMuted} />
          <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
            No hay eventos próximos
          </Text>
          <Text style={[styles.emptySub, { color: theme.textMuted }]}>
            Cuando agregues bloques en Calendario o evaluaciones en Universidad aparecerán aquí automáticamente.
          </Text>
        </View>
      ) : (
        <View style={styles.groupsStack}>
          {grouped.map((group) => (
            <View key={group.dateKey} style={styles.groupBlock}>
              <Text style={[styles.groupHeader, { color: theme.textSecondary }]}>
                {group.label} · {group.dateKey}
              </Text>
              <View
                style={[
                  styles.groupCard,
                  { backgroundColor: cardBg, borderColor: subtleBorder },
                ]}
              >
                {group.items.map((ev, idx) => (
                  <View
                    key={ev.id}
                    style={[
                      styles.eventRow,
                      idx > 0 && {
                        borderTopWidth: 1,
                        borderTopColor: subtleBorder,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.accentBar,
                        { backgroundColor: ev.accentColor },
                      ]}
                    />
                    <View style={styles.eventBody}>
                      <View style={styles.eventTopLine}>
                        <Text
                          style={[styles.eventTitle, { color: theme.textPrimary }]}
                          numberOfLines={1}
                        >
                          {ev.title}
                        </Text>
                        <Text
                          style={[
                            styles.eventTime,
                            {
                              color: ev.isUrgent
                                ? theme.danger
                                : theme.textMuted,
                            },
                          ]}
                        >
                          {ev.timeLabel}
                        </Text>
                      </View>
                      <Text
                        style={[styles.eventSub, { color: theme.textMuted }]}
                        numberOfLines={1}
                      >
                        {ev.subtitle}
                      </Text>
                    </View>

                    <Pressable
                      onPress={() => onCreateNoteForEvent(ev)}
                      style={({ pressed }) => [
                        styles.createNoteBtn,
                        {
                          backgroundColor: theme.pillBg,
                          borderColor: subtleBorder,
                          opacity: pressed ? 0.78 : 1,
                        },
                      ]}
                    >
                      <DocumentAdd size={13} color={theme.accentPrimaryLink} />
                      <Text
                        style={[
                          styles.createNoteBtnText,
                          { color: theme.textPrimary },
                        ]}
                      >
                        Crear nota
                      </Text>
                    </Pressable>
                  </View>
                ))}
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    width: '100%',
    maxWidth: 880,
    alignSelf: 'center',
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.md,
    gap: 20,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 12,
  },
  titleCol: {
    flex: 1,
    minWidth: 240,
    gap: 4,
  },
  titleRow: {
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
    lineHeight: 18,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  linkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  linkBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  emptyCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: spacing.xl,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  emptySub: {
    fontSize: 12.5,
    textAlign: 'center',
    maxWidth: 400,
    lineHeight: 18,
  },
  groupsStack: {
    gap: 18,
  },
  groupBlock: {
    gap: 8,
  },
  groupHeader: {
    fontSize: 12.5,
    fontWeight: '600',
    paddingHorizontal: 2,
  },
  groupCard: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  eventRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  accentBar: {
    width: 3.5,
    height: 34,
    borderRadius: 3,
    flexShrink: 0,
  },
  eventBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  eventTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  eventTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    fontWeight: '600',
  },
  eventTime: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  eventSub: {
    fontSize: 12,
  },
  createNoteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
    flexShrink: 0,
  },
  createNoteBtnText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
});

export default NoteAgendaView;
