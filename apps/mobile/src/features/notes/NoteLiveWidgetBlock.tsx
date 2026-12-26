import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type {
  UniversityCourseRecord,
  UniversityEvaluationRecord,
} from '@organiza/shared/schema';
import {
  ArrowUpRight,
  Calendar,
  Check,
  CheckSquare,
  Flame,
  GraduationCap,
  ListCheck,
  Plus,
  Trash2,
} from '../../components/icons';
import { radii } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import { useTodayCockpit } from '../today';
import {
  UniversityBoardView,
  UniversityCalendarView,
  UniversityCourseModal,
  UniversityEvaluationModal,
  useUniversityManager,
  type UniversityViewMode,
} from '../university';
import type { NoteLiveWidgetConfig } from './noteBlocks';
import { useNotesUpcomingEvents } from './noteUpcomingEvents';

export interface NoteLiveWidgetBlockProps {
  config: NoteLiveWidgetConfig;
  userId: string;
  isFocused: boolean;
  onFocus: () => void;
  onChangeConfig: (next: NoteLiveWidgetConfig) => void;
  onOpenModuleRoute?: (route: '/(tabs)/calendar' | '/(tabs)/reminders' | '/(tabs)/habits') => void;
  onRemoveBlock: () => void;
}

const UniversityLivePanel: React.FC<{
  userId: string;
  initialMode: UniversityViewMode;
  onChangeMode: (mode: UniversityViewMode) => void;
}> = ({ userId, initialMode, onChangeMode }) => {
  const university = useUniversityManager(userId);
  const [viewMode, setViewMode] = useState<UniversityViewMode>(initialMode);
  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<UniversityCourseRecord | null>(null);
  const [evalModalOpen, setEvalModalOpen] = useState(false);
  const [editingEval, setEditingEval] = useState<UniversityEvaluationRecord | null>(null);
  const [defaultCourseId, setDefaultCourseId] = useState<string | null>(null);
  const [defaultDateKey, setDefaultDateKey] = useState<string | null>(null);

  const handleModeChange = (next: UniversityViewMode) => {
    setViewMode(next);
    onChangeMode(next);
  };

  return (
    <>
      <UniversityBoardView
        todayKey={university.todayKey}
        viewMode={viewMode}
        onChangeViewMode={handleModeChange}
        courseSummaries={university.courseSummaries}
        archivedCourses={university.archivedCourses}
        stats={university.stats}
        onPressNewCourse={() => {
          setEditingCourse(null);
          setCourseModalOpen(true);
        }}
        onPressEditCourse={(course) => {
          setEditingCourse(course);
          setCourseModalOpen(true);
        }}
        onRestoreArchivedCourse={(courseId) =>
          university.toggleArchiveCourse(courseId)
        }
        onPressNewEvaluation={(cId) => {
          setEditingEval(null);
          setDefaultCourseId(cId ?? university.activeCourses[0]?.id ?? null);
          setDefaultDateKey(null);
          setEvalModalOpen(true);
        }}
        onPressEditEvaluation={(ev) => {
          setEditingEval(ev);
          setDefaultCourseId(ev.courseId);
          setDefaultDateKey(null);
          setEvalModalOpen(true);
        }}
        onCycleEvaluationStatus={university.cycleEvaluationStatus}
        onQuickCompleteEvaluation={(id) =>
          university.setEvaluationStatus(id, 'completed')
        }
        onSeedStarterCourses={university.seedStarterCourses}
        renderCalendarView={() => (
          <UniversityCalendarView
            todayKey={university.todayKey}
            courses={university.activeCourses}
            courseById={university.courseById}
            evaluations={university.activeEvaluations}
            onPressEvaluation={(ev) => {
              setEditingEval(ev);
              setDefaultCourseId(ev.courseId);
              setDefaultDateKey(null);
              setEvalModalOpen(true);
            }}
            onCycleEvaluationStatus={university.cycleEvaluationStatus}
            onQuickCompleteEvaluation={(id) =>
              university.setEvaluationStatus(id, 'completed')
            }
            onPressAddForDate={(dk) => {
              setEditingEval(null);
              setDefaultCourseId(university.activeCourses[0]?.id ?? null);
              setDefaultDateKey(dk);
              setEvalModalOpen(true);
            }}
          />
        )}
      />

      <UniversityCourseModal
        visible={courseModalOpen}
        course={editingCourse}
        onClose={() => setCourseModalOpen(false)}
        onSave={(payload) => {
          if (editingCourse) {
            university.updateCourse(editingCourse.id, payload);
          } else {
            university.createCourse(payload);
          }
          setCourseModalOpen(false);
        }}
        onToggleArchive={
          editingCourse
            ? (id) => {
                university.toggleArchiveCourse(id);
                setCourseModalOpen(false);
              }
            : undefined
        }
        onDelete={
          editingCourse
            ? (id) => {
                university.deleteCourse(id);
                setCourseModalOpen(false);
              }
            : undefined
        }
      />

      <UniversityEvaluationModal
        visible={evalModalOpen}
        courses={university.activeCourses}
        evaluation={editingEval}
        defaultCourseId={defaultCourseId}
        defaultDateKey={defaultDateKey}
        onClose={() => setEvalModalOpen(false)}
        onSave={(payload) => {
          if (editingEval) {
            university.updateEvaluation(editingEval.id, payload);
          } else {
            university.createEvaluation(payload);
          }
          setEvalModalOpen(false);
        }}
        onDelete={
          editingEval
            ? (id) => {
                university.deleteEvaluation(id);
                setEvalModalOpen(false);
              }
            : undefined
        }
      />
    </>
  );
};

const UpcomingEventsLivePanel: React.FC<{
  daysAhead: number;
  onChangeDaysAhead: (days: number) => void;
}> = ({ daysAhead, onChangeDaysAhead }) => {
  const { theme, isDark } = useTheme();
  const events = useNotesUpcomingEvents(daysAhead, isDark);
  const subtleBorder = isDark
    ? 'rgba(255, 255, 255, 0.08)'
    : 'rgba(15, 17, 21, 0.08)';

  return (
    <View style={styles.liveInner}>
      <View style={styles.filterPillsRow}>
        {[7, 14, 30].map((d) => {
          const active = daysAhead === d;
          return (
            <Pressable
              key={d}
              onPress={() => onChangeDaysAhead(d)}
              style={[
                styles.miniFilterPill,
                {
                  backgroundColor: active
                    ? theme.accentPrimarySoft
                    : theme.pillBg,
                  borderColor: active
                    ? theme.accentPrimaryBorder
                    : subtleBorder,
                },
              ]}
            >
              <Text
                style={[
                  styles.miniFilterText,
                  {
                    color: active
                      ? theme.accentPrimaryLink
                      : theme.textSecondary,
                  },
                ]}
              >
                {d} días
              </Text>
            </Pressable>
          );
        })}
      </View>

      {events.length === 0 ? (
        <Text style={[styles.emptyLiveText, { color: theme.textMuted }]}>
          No hay eventos ni evaluaciones en los próximos {daysAhead} días.
        </Text>
      ) : (
        <View style={styles.liveList}>
          {events.slice(0, 8).map((ev, idx) => (
            <View
              key={ev.id}
              style={[
                styles.liveEventRow,
                idx > 0 && { borderTopWidth: 1, borderTopColor: subtleBorder },
              ]}
            >
              <View style={[styles.dotBar, { backgroundColor: ev.accentColor }]} />
              <View style={styles.liveEventBody}>
                <Text
                  style={[styles.liveItemTitle, { color: theme.textPrimary }]}
                  numberOfLines={1}
                >
                  {ev.title}
                </Text>
                <Text
                  style={[styles.liveItemSub, { color: theme.textMuted }]}
                  numberOfLines={1}
                >
                  {ev.subtitle}
                </Text>
              </View>
              <Text
                style={[
                  styles.liveDateTag,
                  {
                    color: ev.isUrgent
                      ? theme.danger
                      : ev.isToday
                        ? theme.accentPrimaryLink
                        : theme.textMuted,
                  },
                ]}
              >
                {ev.rawDateLabel} · {ev.timeLabel}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
};

const TodayTasksLivePanel: React.FC<{ userId: string }> = ({ userId }) => {
  const { theme, isDark } = useTheme();
  const { tasks, createTask, toggleTask } = useTodayCockpit(userId);
  const [draft, setDraft] = useState('');
  const subtleBorder = isDark
    ? 'rgba(255, 255, 255, 0.08)'
    : 'rgba(15, 17, 21, 0.08)';

  const visibleTasks = tasks.slice(0, 8);

  const handleAdd = () => {
    const clean = draft.trim();
    if (!clean) return;
    createTask({ title: clean, category: 'today', priority: 2 });
    setDraft('');
  };

  return (
    <View style={styles.liveInner}>
      <View
        style={[
          styles.quickAddRow,
          { backgroundColor: theme.inputBg, borderColor: subtleBorder },
        ]}
      >
        <TextInput
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={handleAdd}
          placeholder="Añadir tarea rápida a Hoy..."
          placeholderTextColor={theme.textMuted}
          style={[styles.quickAddInput, { color: theme.textPrimary }]}
        />
        <Pressable
          onPress={handleAdd}
          style={[styles.quickAddBtn, { backgroundColor: theme.accentPrimary }]}
        >
          <Plus size={12} color="#FFFFFF" strokeWidth={2.4} />
        </Pressable>
      </View>

      {visibleTasks.length === 0 ? (
        <Text style={[styles.emptyLiveText, { color: theme.textMuted }]}>
          Sin tareas pendientes. Todo despejado.
        </Text>
      ) : (
        <View style={styles.liveList}>
          {visibleTasks.map((t, idx) => (
            <Pressable
              key={t.id}
              onPress={() => toggleTask(t.id)}
              style={[
                styles.liveCheckRow,
                idx > 0 && { borderTopWidth: 1, borderTopColor: subtleBorder },
              ]}
            >
              <View
                style={[
                  styles.checkCircle,
                  {
                    backgroundColor: t.isCompleted
                      ? theme.accentPrimary
                      : 'transparent',
                    borderColor: t.isCompleted
                      ? theme.accentPrimary
                      : theme.textMuted,
                  },
                ]}
              >
                {t.isCompleted ? (
                  <Check size={11} color="#FFFFFF" strokeWidth={2.5} />
                ) : null}
              </View>
              <Text
                style={[
                  styles.liveItemTitle,
                  {
                    color: t.isCompleted ? theme.textMuted : theme.textPrimary,
                    textDecorationLine: t.isCompleted ? 'line-through' : 'none',
                  },
                ]}
                numberOfLines={1}
              >
                {t.title}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
};

const HabitsTodayLivePanel: React.FC<{ userId: string }> = ({ userId }) => {
  const { theme, isDark } = useTheme();
  const { habits, toggleHabitForToday } = useTodayCockpit(userId);
  const subtleBorder = isDark
    ? 'rgba(255, 255, 255, 0.08)'
    : 'rgba(15, 17, 21, 0.08)';

  return (
    <View style={styles.liveInner}>
      {habits.length === 0 ? (
        <Text style={[styles.emptyLiveText, { color: theme.textMuted }]}>
          Aún no tienes hábitos activos configurados.
        </Text>
      ) : (
        <View style={styles.habitsWrap}>
          {habits.map((h) => (
            <Pressable
              key={h.id}
              onPress={() => toggleHabitForToday(h.id)}
              style={[
                styles.habitChip,
                {
                  backgroundColor: h.completedToday
                    ? theme.accentPrimarySoft
                    : theme.pillBg,
                  borderColor: h.completedToday
                    ? theme.accentPrimaryBorder
                    : subtleBorder,
                },
              ]}
            >
              <View
                style={[
                  styles.checkCircle,
                  {
                    backgroundColor: h.completedToday
                      ? theme.accentPrimary
                      : 'transparent',
                    borderColor: h.completedToday
                      ? theme.accentPrimary
                      : theme.textMuted,
                  },
                ]}
              >
                {h.completedToday ? (
                  <Check size={10} color="#FFFFFF" strokeWidth={2.6} />
                ) : null}
              </View>
              <Text
                style={[
                  styles.habitChipTitle,
                  {
                    color: h.completedToday
                      ? theme.accentPrimaryLink
                      : theme.textPrimary,
                  },
                ]}
                numberOfLines={1}
              >
                {h.title}
              </Text>
              {h.streak > 0 ? (
                <View style={styles.streakMini}>
                  <Flame size={11} color="#EA580C" />
                  <Text style={styles.streakNum}>{h.streak}</Text>
                </View>
              ) : null}
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
};

export const NoteLiveWidgetBlock: React.FC<NoteLiveWidgetBlockProps> = ({
  config,
  userId,
  isFocused,
  onFocus,
  onChangeConfig,
  onOpenModuleRoute,
  onRemoveBlock,
}) => {
  const { theme, isDark } = useTheme();
  const subtleBorder = isDark
    ? 'rgba(255, 255, 255, 0.09)'
    : 'rgba(15, 17, 21, 0.09)';
  const surfaceBg = isDark ? '#14171E' : '#FFFFFF';

  const meta = (() => {
    switch (config.kind) {
      case 'university_board':
      case 'university_calendar':
        return {
          Icon: GraduationCap,
          color: '#EA580C',
          badge: 'Universidad · Vivo',
          route: '/(tabs)/reminders' as const,
        };
      case 'upcoming_events':
        return {
          Icon: Calendar,
          color: '#2563EB',
          badge: 'Agenda · Vivo',
          route: '/(tabs)/calendar' as const,
        };
      case 'today_tasks':
        return {
          Icon: ListCheck,
          color: '#FA6B6B',
          badge: 'Tareas · Vivo',
          route: '/(tabs)/reminders' as const,
        };
      case 'habits_today':
      default:
        return {
          Icon: CheckSquare,
          color: '#10B981',
          badge: 'Hábitos · Vivo',
          route: '/(tabs)/habits' as const,
        };
    }
  })();

  const IconComp = meta.Icon;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: surfaceBg,
          borderColor: isFocused ? theme.accentPrimaryBorder : subtleBorder,
        },
      ]}
    >
      <View style={[styles.headerBar, { borderBottomColor: subtleBorder }]}>
        <View style={styles.headerLeft}>
          <IconComp size={15} color={meta.color} />
          <TextInput
            value={config.title ?? ''}
            onFocus={onFocus}
            onChangeText={(txt) => onChangeConfig({ ...config, title: txt })}
            placeholder={meta.badge}
            placeholderTextColor={theme.textMuted}
            style={[styles.titleInput, { color: theme.textPrimary }]}
          />
          <View style={[styles.liveBadge, { backgroundColor: theme.pillBg }]}>
            <View style={[styles.liveDot, { backgroundColor: meta.color }]} />
            <Text style={[styles.liveBadgeText, { color: theme.textMuted }]}>
              {meta.badge}
            </Text>
          </View>
        </View>

        <View style={styles.headerRight}>
          {onOpenModuleRoute ? (
            <Pressable
              onPress={() => onOpenModuleRoute(meta.route)}
              style={[styles.iconBtn, { backgroundColor: theme.pillBg }]}
              accessibilityLabel="Abrir módulo completo"
            >
              <ArrowUpRight size={12} color={theme.textSecondary} strokeWidth={2} />
            </Pressable>
          ) : null}
          <Pressable
            onPress={onRemoveBlock}
            style={[styles.iconBtn, { backgroundColor: theme.dangerSoft }]}
          >
            <Trash2 size={12} color={theme.danger} />
          </Pressable>
        </View>
      </View>

      <View style={styles.bodyWrap}>
        {config.kind === 'university_board' || config.kind === 'university_calendar' ? (
          <UniversityLivePanel
            userId={userId}
            initialMode={config.kind === 'university_calendar' ? 'calendar' : 'board'}
            onChangeMode={(mode) =>
              onChangeConfig({
                ...config,
                kind: mode === 'calendar' ? 'university_calendar' : 'university_board',
              })
            }
          />
        ) : config.kind === 'upcoming_events' ? (
          <UpcomingEventsLivePanel
            daysAhead={config.daysAhead ?? 14}
            onChangeDaysAhead={(daysAhead) =>
              onChangeConfig({ ...config, daysAhead })
            }
          />
        ) : config.kind === 'today_tasks' ? (
          <TodayTasksLivePanel userId={userId} />
        ) : (
          <HabitsTodayLivePanel userId={userId} />
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderBottomWidth: 1,
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minWidth: 0,
  },
  titleInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    fontWeight: '700',
    paddingVertical: 0,
  },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  liveBadgeText: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  iconBtn: {
    width: 26,
    height: 26,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bodyWrap: {
    padding: 12,
  },
  liveInner: {
    gap: 10,
  },
  filterPillsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  miniFilterPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  miniFilterText: {
    fontSize: 11,
    fontWeight: '600',
  },
  emptyLiveText: {
    fontSize: 12.5,
    paddingVertical: 8,
  },
  liveList: {
    gap: 0,
  },
  liveEventRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingVertical: 9,
  },
  dotBar: {
    width: 3.5,
    height: 26,
    borderRadius: 3,
  },
  liveEventBody: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  liveItemTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
  },
  liveItemSub: {
    fontSize: 11.5,
  },
  liveDateTag: {
    fontSize: 11,
    fontWeight: '600',
    flexShrink: 0,
  },
  quickAddRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 9,
    paddingLeft: 10,
    paddingRight: 5,
    paddingVertical: 4,
  },
  quickAddInput: {
    flex: 1,
    fontSize: 13,
    paddingVertical: 4,
    minWidth: 0,
  },
  quickAddBtn: {
    width: 26,
    height: 26,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  liveCheckRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingVertical: 8,
  },
  checkCircle: {
    width: 18,
    height: 18,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  habitsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  habitChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  habitChipTitle: {
    fontSize: 12.5,
    fontWeight: '600',
    maxWidth: 180,
  },
  streakMini: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  streakNum: {
    fontSize: 11,
    fontWeight: '700',
    color: '#EA580C',
  },
});

export default NoteLiveWidgetBlock;
