import React, { useMemo } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import type { NotePageRecord } from '@organiza/shared/schema';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  Clock,
  GraduationCap,
  Lock,
  Plus,
  Sparkles,
  Star,
} from '../../components/icons';
import { fontFamilies, radii, spacing, typography } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import {
  extractFirstVisualFromPage,
  resolveCoverPreset,
} from './noteDocument';
import { NoteCoverSurface, NotePageIcon } from './NotePageIcon';
import { isNotePinLocked } from './notePinLock';
import { NOTE_TEMPLATES, type NoteTemplateId } from './noteTemplates';
import { getNoteDisplayTitle, hasCustomNoteTitle } from './noteTree';
import type { NotesUpcomingEventItem } from './noteUpcomingEvents';

export interface NoteHomeViewProps {
  userName?: string | null;
  recentPages: NotePageRecord[];
  pinnedPages: NotePageRecord[];
  upcomingEvents: NotesUpcomingEventItem[];
  onSelectPage: (pageId: string) => void;
  onCreatePage: () => void;
  onSelectTemplate: (templateId: NoteTemplateId) => void;
  onOpenLibrary: () => void;
  onOpenAgenda: () => void;
  onOpenCalendarTab: () => void;
}

function getGreetingByHour(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Buenos días';
  if (hour < 20) return 'Buenas tardes';
  return 'Buenas noches';
}

function formatRelativeTimeEs(timestamp: number): string {
  const diffMs = Math.max(0, Date.now() - timestamp);
  const mins = Math.floor(diffMs / 60000);
  if (mins < 2) return 'Ahora';
  if (mins < 60) return `Hace ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Hace ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Ayer';
  if (days < 7) return `Hace ${days} días`;
  try {
    return new Date(timestamp).toLocaleDateString('es-CL', {
      day: 'numeric',
      month: 'short',
    });
  } catch {
    return 'Reciente';
  }
}

export const NoteHomeView: React.FC<NoteHomeViewProps> = ({
  userName,
  recentPages,
  pinnedPages,
  upcomingEvents,
  onSelectPage,
  onCreatePage,
  onSelectTemplate,
  onOpenLibrary,
  onOpenAgenda,
  onOpenCalendarTab,
}) => {
  const { theme, isDark } = useTheme();
  const { width } = useWindowDimensions();
  const isWide = width >= 980;
  const firstName = userName?.trim().split(/\s+/)[0] || null;
  const greeting = useMemo(
    () => (firstName ? `${getGreetingByHour()}, ${firstName}` : getGreetingByHour()),
    [firstName]
  );

  const subtleBorder = isDark
    ? 'rgba(255, 255, 255, 0.08)'
    : 'rgba(15, 17, 21, 0.08)';
  const cardBg = isDark ? '#15181F' : '#FFFFFF';

  const topRecents = recentPages.slice(0, 8);
  const topEvents = upcomingEvents.slice(0, 5);

  return (
    <View style={styles.root}>
      {/* Saludo central estilo Notion Home */}
      <View style={styles.heroBlock}>
        <Text style={[styles.greetingTitle, { color: theme.textPrimary }]}>
          {greeting}
        </Text>
        <View style={styles.quickActionPills}>
          <Pressable
            onPress={onCreatePage}
            style={({ pressed }) => [
              styles.heroPillPrimary,
              {
                backgroundColor: theme.accentPrimary,
                opacity: pressed ? 0.88 : 1,
              },
            ]}
          >
            <Plus size={14} color="#FFFFFF" strokeWidth={2.2} />
            <Text style={styles.heroPillPrimaryText}>Nueva página</Text>
          </Pressable>

          <Pressable
            onPress={() => onSelectTemplate('university_hub')}
            style={({ pressed }) => [
              styles.heroPill,
              {
                backgroundColor: cardBg,
                borderColor: subtleBorder,
                opacity: pressed ? 0.82 : 1,
              },
            ]}
          >
            <GraduationCap size={14} color="#EA580C" />
            <Text style={[styles.heroPillText, { color: theme.textPrimary }]}>
              Hub Universidad
            </Text>
          </Pressable>

          <Pressable
            onPress={onOpenLibrary}
            style={({ pressed }) => [
              styles.heroPill,
              {
                backgroundColor: cardBg,
                borderColor: subtleBorder,
                opacity: pressed ? 0.82 : 1,
              },
            ]}
          >
            <BookOpen size={14} color={theme.textSecondary} />
            <Text style={[styles.heroPillText, { color: theme.textPrimary }]}>
              Biblioteca
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Visitadas recientemente (Tarjetas estilo Notion con portada + ícono) */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleRow}>
            <Clock size={14} color={theme.textMuted} />
            <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>
              Visitadas recientemente
            </Text>
          </View>
          <Pressable onPress={onOpenLibrary} style={styles.sectionLinkBtn}>
            <Text style={[styles.sectionLinkText, { color: theme.textMuted }]}>
              Ver todas
            </Text>
            <ArrowRight size={12} color={theme.textMuted} strokeWidth={2} />
          </Pressable>
        </View>

        {topRecents.length === 0 ? (
          <Pressable
            onPress={onCreatePage}
            style={[
              styles.emptyCard,
              { backgroundColor: cardBg, borderColor: subtleBorder },
            ]}
          >
            <Sparkles size={20} color={theme.accentPrimaryLink} />
            <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
              Crea tu primera página estilo Notion
            </Text>
            <Text style={[styles.emptySubtitle, { color: theme.textMuted }]}>
              Combina texto, portadas, galerías, bases de datos y vistas vivas de Organiza.
            </Text>
          </Pressable>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.recentCarousel}
          >
            {topRecents.map((page) => {
              const visual = extractFirstVisualFromPage(page);
              const isLocked = isNotePinLocked(page);
              const hasTitle = hasCustomNoteTitle(page);
              return (
                <Pressable
                  key={`home_rec_${page.id}`}
                  onPress={() => onSelectPage(page.id)}
                  style={({ pressed }) => [
                    styles.recentCard,
                    {
                      backgroundColor: cardBg,
                      borderColor: subtleBorder,
                      opacity: pressed ? 0.88 : 1,
                    },
                  ]}
                >
                  <NoteCoverSurface
                    cover={visual?.kind === 'cover' ? visual.cover : null}
                    fallbackImageUrl={visual?.kind === 'image' ? visual.url : null}
                    style={styles.recentCardBanner}
                  />

                  <View style={styles.recentCardBody}>
                    <View
                      style={[
                        styles.recentCardIconBadge,
                        {
                          backgroundColor: cardBg,
                          borderColor: subtleBorder,
                        },
                      ]}
                    >
                      <NotePageIcon
                        page={page}
                        size={18}
                        defaultColor={theme.textPrimary}
                      />
                    </View>

                    <View style={styles.recentTitleRow}>
                      <Text
                        style={[
                          styles.recentCardTitle,
                          {
                            color: hasTitle
                              ? theme.textPrimary
                              : theme.textMuted,
                          },
                        ]}
                        numberOfLines={2}
                      >
                        {getNoteDisplayTitle(page)}
                      </Text>
                      {isLocked ? (
                        <Lock size={11} color={theme.textMuted} />
                      ) : null}
                    </View>

                    <Text
                      style={[styles.recentCardTime, { color: theme.textMuted }]}
                      numberOfLines={1}
                    >
                      {formatRelativeTimeEs(page.updatedAt)}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
      </View>

      {/* Grid 2 columnas en Desktop: Próximos Eventos + Favoritos */}
      <View style={[styles.twoColGrid, isWide && styles.twoColGridWide]}>
        {/* Próximos eventos */}
        <View style={[styles.section, isWide && styles.twoColMain]}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitleRow}>
              <Calendar size={14} color={theme.textMuted} />
              <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>
                Próximos eventos
              </Text>
            </View>
            <Pressable onPress={onOpenAgenda} style={styles.sectionLinkBtn}>
              <Text style={[styles.sectionLinkText, { color: theme.textMuted }]}>
                Abrir agenda
              </Text>
              <ArrowRight size={12} color={theme.textMuted} strokeWidth={2} />
            </Pressable>
          </View>

          <View
            style={[
              styles.panelCard,
              { backgroundColor: cardBg, borderColor: subtleBorder },
            ]}
          >
            {topEvents.length === 0 ? (
              <View style={styles.emptyPanelInner}>
                <Calendar size={20} color={theme.textMuted} />
                <Text style={[styles.emptyPanelText, { color: theme.textMuted }]}>
                  No hay eventos próximos en los siguientes 14 días.
                </Text>
                <Pressable
                  onPress={onOpenCalendarTab}
                  style={[
                    styles.subtleActionBtn,
                    { borderColor: subtleBorder, backgroundColor: theme.pillBg },
                  ]}
                >
                  <Text
                    style={[
                      styles.subtleActionBtnText,
                      { color: theme.textPrimary },
                    ]}
                  >
                    Ir al Calendario
                  </Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.eventsList}>
                {topEvents.map((ev, idx) => (
                  <Pressable
                    key={ev.id}
                    onPress={onOpenAgenda}
                    style={[
                      styles.eventItem,
                      idx > 0 && {
                        borderTopWidth: 1,
                        borderTopColor: subtleBorder,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.eventBar,
                        { backgroundColor: ev.accentColor },
                      ]}
                    />
                    <View style={styles.eventMainCol}>
                      <Text
                        style={[styles.eventItemTitle, { color: theme.textPrimary }]}
                        numberOfLines={1}
                      >
                        {ev.title}
                      </Text>
                      <Text
                        style={[styles.eventItemSub, { color: theme.textMuted }]}
                        numberOfLines={1}
                      >
                        {ev.subtitle}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.eventDatePill,
                        {
                          backgroundColor: ev.isUrgent
                            ? theme.dangerSoft
                            : ev.isToday
                              ? theme.accentPrimarySoft
                              : theme.pillBg,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.eventDateText,
                          {
                            color: ev.isUrgent
                              ? theme.danger
                              : ev.isToday
                                ? theme.accentPrimaryLink
                                : theme.textSecondary,
                          },
                        ]}
                      >
                        {ev.rawDateLabel} · {ev.timeLabel}
                      </Text>
                    </View>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        </View>

        {/* Favoritos */}
        <View style={[styles.section, isWide && styles.twoColSide]}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitleRow}>
              <Star size={14} color={theme.textMuted} />
              <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>
                Favoritos
              </Text>
            </View>
          </View>

          <View
            style={[
              styles.panelCard,
              { backgroundColor: cardBg, borderColor: subtleBorder },
            ]}
          >
            {pinnedPages.length === 0 ? (
              <View style={styles.emptyPanelInner}>
                <Star size={18} color={theme.textMuted} />
                <Text style={[styles.emptyPanelText, { color: theme.textMuted }]}>
                  Fija tus hubs principales (como Home o Udla) con ★ para verlos aquí.
                </Text>
              </View>
            ) : (
              <View style={styles.favList}>
                {pinnedPages.map((page, idx) => (
                  <Pressable
                    key={`home_fav_${page.id}`}
                    onPress={() => onSelectPage(page.id)}
                    style={({ pressed }) => [
                      styles.favRow,
                      idx > 0 && {
                        borderTopWidth: 1,
                        borderTopColor: subtleBorder,
                      },
                      pressed && { opacity: 0.78 },
                    ]}
                  >
                    <NotePageIcon
                      page={page}
                      size={17}
                      defaultColor={theme.textPrimary}
                    />
                    <Text
                      style={[styles.favTitle, { color: theme.textPrimary }]}
                      numberOfLines={1}
                    >
                      {getNoteDisplayTitle(page)}
                    </Text>
                    <ArrowRight size={13} color={theme.textMuted} strokeWidth={2} />
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        </View>
      </View>

      {/* Plantillas rápidas estilo Notion */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleRow}>
            <Sparkles size={14} color={theme.textMuted} />
            <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>
              Crear desde plantilla
            </Text>
          </View>
        </View>

        <View style={styles.templateGrid}>
          {NOTE_TEMPLATES.map((tpl) => {
            const preset = resolveCoverPreset(tpl.coverPreset);
            return (
              <Pressable
                key={tpl.id}
                onPress={() => onSelectTemplate(tpl.id)}
                style={({ pressed }) => [
                  styles.tplCard,
                  {
                    width: isWide ? '31.8%' : width >= 620 ? '48.2%' : '100%',
                    backgroundColor: cardBg,
                    borderColor: subtleBorder,
                    opacity: pressed ? 0.86 : 1,
                  },
                ]}
              >
                <NoteCoverSurface
                  cover={
                    preset
                      ? { type: preset.type, value: preset.id }
                      : null
                  }
                  style={styles.tplAccentStrip}
                />
                <View style={styles.tplCardBody}>
                  <View style={styles.tplTitleRow}>
                    <NotePageIcon
                      iconStyle={{
                        kind: 'vector',
                        value: tpl.icon,
                        color: tpl.iconColor,
                      }}
                      size={17}
                    />
                    <Text
                      style={[styles.tplTitle, { color: theme.textPrimary }]}
                      numberOfLines={1}
                    >
                      {tpl.title}
                    </Text>
                  </View>
                  <Text
                    style={[styles.tplSub, { color: theme.textMuted }]}
                    numberOfLines={2}
                  >
                    {tpl.subtitle}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>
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
    gap: 28,
  },
  heroBlock: {
    alignItems: 'flex-start',
    gap: 14,
  },
  greetingTitle: {
    fontSize: 30,
    lineHeight: 36,
    letterSpacing: -0.6,
    fontFamily: fontFamilies.displayBold,
  },
  quickActionPills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  heroPillPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radii.pill,
  },
  heroPillPrimaryText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  heroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  heroPillText: {
    fontSize: 13,
    fontWeight: '500',
  },
  section: {
    gap: 10,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  sectionLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  sectionLinkText: {
    fontSize: 12,
    fontWeight: '500',
  },
  recentCarousel: {
    gap: 12,
    paddingVertical: 2,
  },
  recentCard: {
    width: 172,
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  recentCardBanner: {
    height: 54,
    width: '100%',
  },
  recentCardBody: {
    paddingHorizontal: 12,
    paddingBottom: 12,
    paddingTop: 6,
    gap: 6,
  },
  recentCardIconBadge: {
    width: 32,
    height: 32,
    borderRadius: 9,
    borderWidth: 1,
    marginTop: -22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 4,
    minHeight: 34,
  },
  recentCardTitle: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 17,
    fontWeight: '600',
  },
  recentCardTime: {
    fontSize: 11,
  },
  emptyCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: spacing.lg,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: {
    fontSize: 15,
    ...typography.heading3,
  },
  emptySubtitle: {
    fontSize: 12.5,
    textAlign: 'center',
  },
  twoColGrid: {
    gap: 20,
  },
  twoColGridWide: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  twoColMain: {
    flex: 1.45,
  },
  twoColSide: {
    flex: 1,
  },
  panelCard: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  emptyPanelInner: {
    padding: spacing.lg,
    alignItems: 'center',
    gap: 8,
  },
  emptyPanelText: {
    fontSize: 12.5,
    textAlign: 'center',
    lineHeight: 18,
  },
  subtleActionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
    marginTop: 2,
  },
  subtleActionBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  eventsList: {
    paddingHorizontal: 12,
  },
  eventItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 11,
  },
  eventBar: {
    width: 3.5,
    height: 30,
    borderRadius: 3,
    flexShrink: 0,
  },
  eventMainCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  eventItemTitle: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  eventItemSub: {
    fontSize: 11.5,
  },
  eventDatePill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.pill,
    flexShrink: 0,
  },
  eventDateText: {
    fontSize: 11,
    fontWeight: '600',
  },
  favList: {
    paddingHorizontal: 12,
  },
  favRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 11,
  },
  favTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 13.5,
    fontWeight: '500',
  },
  templateGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  tplCard: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  tplAccentStrip: {
    height: 10,
    width: '100%',
  },
  tplCardBody: {
    padding: 13,
    gap: 6,
  },
  tplTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tplTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    fontWeight: '600',
  },
  tplSub: {
    fontSize: 12,
    lineHeight: 17,
  },
});

export default NoteHomeView;
