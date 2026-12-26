import { useEffect, useMemo, useState } from 'react';
import type {
  UniversityCourseRecord,
  UniversityEvaluationRecord,
  WorkBlockRecord,
} from '@organiza/shared/schema';
import {
  getTodayDateKey,
  localStore,
  subscribeDatabaseChanges,
} from '../../db/client';
import { addDaysKey, resolveCoursePalette } from '../university/universityUtils';

export interface NotesUpcomingEventItem {
  id: string;
  kind: 'work_block' | 'university_eval';
  title: string;
  subtitle: string;
  dateKey: string;
  timeLabel: string;
  accentColor: string;
  isToday: boolean;
  isUrgent: boolean;
  rawDateLabel: string;
}

const SHORT_MONTHS_ES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
] as const;

const SHORT_WEEKDAYS_ES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'] as const;

function formatShortDateLabel(dateKey: string, todayKey: string, tomorrowKey: string): string {
  if (dateKey === todayKey) return 'Hoy';
  if (dateKey === tomorrowKey) return 'Mañana';
  const [yStr, mStr, dStr] = dateKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (!y || !m || !d) return dateKey;
  const dt = new Date(y, m - 1, d);
  const wd = SHORT_WEEKDAYS_ES[dt.getDay()] ?? '';
  const mon = SHORT_MONTHS_ES[m - 1] ?? '';
  return `${wd} ${d} ${mon}`;
}

export function buildUpcomingEventsList(
  workBlocks: WorkBlockRecord[],
  evaluations: UniversityEvaluationRecord[],
  courses: UniversityCourseRecord[],
  daysAhead = 14,
  isDark = false
): NotesUpcomingEventItem[] {
  const todayKey = getTodayDateKey();
  const tomorrowKey = addDaysKey(todayKey, 1);
  const endKey = addDaysKey(todayKey, Math.max(1, daysAhead));
  const courseById = new Map(
    courses.filter((c) => !c.isArchived && !c.deletedAt).map((c) => [c.id, c])
  );

  const items: NotesUpcomingEventItem[] = [];

  // 1. Evaluaciones universitarias activas o próximas (no completadas)
  for (const ev of evaluations) {
    if (ev.deletedAt || ev.status === 'completed') continue;
    const course = courseById.get(ev.courseId);
    if (!course) continue;
    // Incluir si termina hoy o después, y empieza dentro de la ventana
    if (ev.endDate < todayKey || ev.startDate > endKey) continue;

    const palette = resolveCoursePalette(course.color, isDark);
    const activeDateKey = ev.startDate <= todayKey ? todayKey : ev.startDate;
    const isToday = activeDateKey === todayKey;
    const isLastDay = ev.endDate === todayKey;

    items.push({
      id: `uni_${ev.id}`,
      kind: 'university_eval',
      title: ev.title,
      subtitle: `${course.name}${ev.startDate !== ev.endDate ? ` · hasta ${formatShortDateLabel(ev.endDate, todayKey, tomorrowKey)}` : ''}`,
      dateKey: activeDateKey,
      timeLabel: isLastDay ? 'Último día' : ev.reminderTime || 'Todo el día',
      accentColor: palette.swatch,
      isToday,
      isUrgent: isLastDay,
      rawDateLabel: formatShortDateLabel(activeDateKey, todayKey, tomorrowKey),
    });
  }

  // 2. Bloques de calendario dentro de los próximos N días
  const seenBlocks = new Set<string>();
  for (let offset = 0; offset <= daysAhead; offset += 1) {
    const dk = addDaysKey(todayKey, offset);
    const dayBlocks = localStore.getWorkBlocksForDate(dk);
    for (const block of dayBlocks) {
      const dedupeKey = `${block.id}_${dk}`;
      if (seenBlocks.has(dedupeKey)) continue;
      seenBlocks.add(dedupeKey);

      const typeColorMap: Record<string, string> = {
        work_shift: '#7C3AED',
        deep_work: '#2563EB',
        meeting: '#EA580C',
        break: '#10B981',
        personal: '#FA6B6B',
      };

      items.push({
        id: `wb_${dedupeKey}`,
        kind: 'work_block',
        title: block.title,
        subtitle: block.locationOrLink || (block.isAllDay ? 'Todo el día' : `${block.startTime} – ${block.endTime}`),
        dateKey: dk,
        timeLabel: block.isAllDay ? 'Todo el día' : block.startTime,
        accentColor: block.color || typeColorMap[block.blockType] || '#FA6B6B',
        isToday: dk === todayKey,
        isUrgent: false,
        rawDateLabel: formatShortDateLabel(dk, todayKey, tomorrowKey),
      });
    }
  }

  // Evitar mostrar bloques que ya fueron pasados por workBlocks si getWorkBlocksForDate los resolvió
  void workBlocks;

  items.sort((a, b) => {
    if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
    if (a.isUrgent !== b.isUrgent) return a.isUrgent ? -1 : 1;
    return a.timeLabel.localeCompare(b.timeLabel);
  });

  return items;
}

export function useNotesUpcomingEvents(daysAhead = 14, isDark = false): NotesUpcomingEventItem[] {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    return subscribeDatabaseChanges(() => {
      setTick((t) => t + 1);
    });
  }, []);

  return useMemo(() => {
    void tick;
    const workBlocks = localStore.getAllWorkBlocks();
    const evaluations = localStore.getUniversityEvaluations();
    const courses = localStore.getUniversityCourses(false);
    return buildUpcomingEventsList(workBlocks, evaluations, courses, daysAhead, isDark);
  }, [tick, daysAhead, isDark]);
}
