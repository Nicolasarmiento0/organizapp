import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import type {
  UniversityCourseColor,
  UniversityCourseRecord,
  UniversityEvaluationRecord,
  UniversityEvaluationStatus,
} from '@organiza/shared/schema';
import {
  createLocalId,
  getTodayDateKey,
  localStore,
  nextMonotonicTimestamp,
  notifyDatabaseChanged,
  subscribeDatabaseChanges,
} from '../../db/client';
import { triggerBackgroundSync } from '../../db/sync';
import {
  cancelUniversityEvaluationNotifications,
  scheduleUniversityEvaluationNotifications,
} from '../../services/notifications';
import {
  getDeviceTimezone,
  getEvaluationTemporalInfo,
  getNextEvaluationStatus,
  isValidTimeHHmm,
  STARTER_UNIVERSITY_COURSES,
  type UniversityCourseSummary,
} from './universityUtils';

export interface CreateCourseInput {
  name: string;
  color: UniversityCourseColor;
}

export interface UpdateCourseInput {
  name?: string;
  color?: UniversityCourseColor;
  sortOrder?: number;
}

export interface CreateEvaluationInput {
  courseId: string;
  title: string;
  status?: UniversityEvaluationStatus;
  startDate: string;
  endDate: string;
  reminderEnabled?: boolean;
  reminderTime?: string;
  notifyLastDayEvening?: boolean;
  notes?: string | null;
}

export interface UpdateEvaluationInput {
  courseId?: string;
  title?: string;
  status?: UniversityEvaluationStatus;
  startDate?: string;
  endDate?: string;
  reminderEnabled?: boolean;
  reminderTime?: string;
  notifyLastDayEvening?: boolean;
  notes?: string | null;
}

export interface ActiveTodayEvaluationItem {
  evaluation: UniversityEvaluationRecord;
  course: UniversityCourseRecord;
  daysRemaining: number;
  isLastDay: boolean;
  badgeLabel: string;
}

export interface UniversityStats {
  activeCourseCount: number;
  archivedCourseCount: number;
  totalEvaluations: number;
  pendingCount: number;
  inProgressCount: number;
  completedCount: number;
  activeTodayCount: number;
  overdueCount: number;
}

function syncNativeNotificationsForEval(
  ev: UniversityEvaluationRecord,
  course?: UniversityCourseRecord
): void {
  if (Platform.OS === 'web') return;
  if (ev.deletedAt || !course || course.deletedAt || course.isArchived) {
    void cancelUniversityEvaluationNotifications(ev.id);
    return;
  }
  void scheduleUniversityEvaluationNotifications({
    evaluationId: ev.id,
    courseName: course.name,
    title: ev.title,
    startDate: ev.startDate,
    endDate: ev.endDate,
    reminderEnabled: Boolean(ev.reminderEnabled),
    reminderTime: ev.reminderTime || '09:00',
    notifyLastDayEvening: Boolean(ev.notifyLastDayEvening),
    isCompleted: ev.status === 'completed',
  });
}

export function useUniversityManager(userId = '') {
  const [allCourses, setAllCourses] = useState<UniversityCourseRecord[]>(() =>
    localStore.getUniversityCourses(true)
  );
  const [evaluations, setEvaluations] = useState<UniversityEvaluationRecord[]>(
    () => localStore.getUniversityEvaluations()
  );

  const refresh = useCallback(() => {
    setAllCourses(localStore.getUniversityCourses(true));
    setEvaluations(localStore.getUniversityEvaluations());
  }, []);

  useEffect(() => {
    refresh();
    return subscribeDatabaseChanges(refresh);
  }, [refresh]);

  const todayKey = getTodayDateKey();

  const activeCourses = useMemo(
    () => allCourses.filter((c) => !c.isArchived),
    [allCourses]
  );

  const archivedCourses = useMemo(
    () => allCourses.filter((c) => c.isArchived),
    [allCourses]
  );

  const courseById = useMemo(() => {
    const map = new Map<string, UniversityCourseRecord>();
    for (const c of allCourses) {
      map.set(c.id, c);
    }
    return map;
  }, [allCourses]);

  const activeCourseIds = useMemo(
    () => new Set(activeCourses.map((c) => c.id)),
    [activeCourses]
  );

  const activeEvaluations = useMemo(
    () => evaluations.filter((ev) => activeCourseIds.has(ev.courseId)),
    [evaluations, activeCourseIds]
  );

  const courseSummaries = useMemo<UniversityCourseSummary[]>(() => {
    const grouped = new Map<string, UniversityEvaluationRecord[]>();
    for (const ev of evaluations) {
      const list = grouped.get(ev.courseId);
      if (list) {
        list.push(ev);
      } else {
        grouped.set(ev.courseId, [ev]);
      }
    }

    return activeCourses.map((course) => {
      const items = grouped.get(course.id) ?? [];
      let completedCount = 0;
      let pendingCount = 0;
      let activeTodayCount = 0;

      for (const item of items) {
        if (item.status === 'completed') {
          completedCount += 1;
        } else {
          pendingCount += 1;
          const temp = getEvaluationTemporalInfo(item, todayKey);
          if (temp.kind === 'active_today') {
            activeTodayCount += 1;
          }
        }
      }

      return {
        course,
        evaluations: items,
        totalCount: items.length,
        completedCount,
        pendingCount,
        activeTodayCount,
      };
    });
  }, [activeCourses, evaluations, todayKey]);

  const activeTodayEvaluations = useMemo<ActiveTodayEvaluationItem[]>(() => {
    const items: ActiveTodayEvaluationItem[] = [];
    for (const ev of activeEvaluations) {
      if (ev.status === 'completed') continue;
      const temp = getEvaluationTemporalInfo(ev, todayKey);
      if (temp.kind !== 'active_today') continue;
      const course = courseById.get(ev.courseId);
      if (!course || course.isArchived) continue;
      items.push({
        evaluation: ev,
        course,
        daysRemaining: temp.daysRemaining,
        isLastDay: temp.isLastDay,
        badgeLabel: temp.badgeLabel,
      });
    }
    return items.sort((a, b) => {
      if (a.daysRemaining !== b.daysRemaining) {
        return a.daysRemaining - b.daysRemaining;
      }
      return a.evaluation.title.localeCompare(b.evaluation.title);
    });
  }, [activeEvaluations, courseById, todayKey]);

  const stats = useMemo<UniversityStats>(() => {
    let pendingCount = 0;
    let inProgressCount = 0;
    let completedCount = 0;
    let activeTodayCount = 0;
    let overdueCount = 0;

    for (const ev of activeEvaluations) {
      if (ev.status === 'completed') {
        completedCount += 1;
        continue;
      }
      if (ev.status === 'in_progress') {
        inProgressCount += 1;
      } else {
        pendingCount += 1;
      }
      const temp = getEvaluationTemporalInfo(ev, todayKey);
      if (temp.kind === 'active_today') activeTodayCount += 1;
      if (temp.kind === 'overdue') overdueCount += 1;
    }

    return {
      activeCourseCount: activeCourses.length,
      archivedCourseCount: archivedCourses.length,
      totalEvaluations: activeEvaluations.length,
      pendingCount,
      inProgressCount,
      completedCount,
      activeTodayCount,
      overdueCount,
    };
  }, [activeCourses.length, archivedCourses.length, activeEvaluations, todayKey]);

  const createCourse = useCallback(
    (input: CreateCourseInput): UniversityCourseRecord | null => {
      const cleanName = input.name.trim();
      if (!cleanName) return null;

      const existingCourses = localStore.getUniversityCourses(true);
      const maxOrder = existingCourses.reduce(
        (acc, c) => Math.max(acc, c.sortOrder),
        -1
      );
      const now = nextMonotonicTimestamp();
      const record: UniversityCourseRecord = {
        id: createLocalId(),
        userId: userId || localStore.getActiveUserId(),
        name: cleanName,
        color: input.color,
        sortOrder: maxOrder + 1,
        isArchived: false,
        isDirty: true,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      };

      localStore.upsertUniversityCourse(record);
      notifyDatabaseChanged();
      triggerBackgroundSync();
      return record;
    },
    [userId]
  );

  const updateCourse = useCallback(
    (courseId: string, patch: UpdateCourseInput) => {
      const existing = localStore.getUniversityCourseById(courseId);
      if (!existing) return;

      const now = nextMonotonicTimestamp(existing.updatedAt);
      const nextName =
        patch.name !== undefined ? patch.name.trim() || existing.name : existing.name;

      localStore.updateUniversityCourse(courseId, {
        name: nextName,
        color: patch.color ?? existing.color,
        sortOrder:
          patch.sortOrder !== undefined ? patch.sortOrder : existing.sortOrder,
        isDirty: true,
        updatedAt: now,
      });

      notifyDatabaseChanged();
      triggerBackgroundSync();
    },
    []
  );

  const toggleArchiveCourse = useCallback((courseId: string) => {
    const existing = localStore.getUniversityCourseById(courseId);
    if (!existing) return;

    const nextArchived = !existing.isArchived;
    const now = nextMonotonicTimestamp(existing.updatedAt);
    localStore.updateUniversityCourse(courseId, {
      isArchived: nextArchived,
      isDirty: true,
      updatedAt: now,
    });

    const updatedCourse: UniversityCourseRecord = {
      ...existing,
      isArchived: nextArchived,
      updatedAt: now,
    };

    const courseEvals = localStore
      .getUniversityEvaluations()
      .filter((ev) => ev.courseId === courseId);
    for (const ev of courseEvals) {
      syncNativeNotificationsForEval(ev, updatedCourse);
    }

    notifyDatabaseChanged();
    triggerBackgroundSync();
  }, []);

  const deleteCourse = useCallback((courseId: string) => {
    const existing = localStore.getUniversityCourseById(courseId);
    if (!existing) return;

    const now = nextMonotonicTimestamp(existing.updatedAt);
    localStore.updateUniversityCourse(courseId, {
      deletedAt: now,
      isDirty: true,
      updatedAt: now,
    });

    const relatedEvals = localStore
      .getUniversityEvaluations()
      .filter((ev) => ev.courseId === courseId);
    for (const ev of relatedEvals) {
      localStore.updateUniversityEvaluation(ev.id, {
        deletedAt: now,
        isDirty: true,
        updatedAt: nextMonotonicTimestamp(Math.max(now, ev.updatedAt)),
      });
      void cancelUniversityEvaluationNotifications(ev.id);
    }

    notifyDatabaseChanged();
    triggerBackgroundSync();
  }, []);

  const seedStarterCourses = useCallback((): UniversityCourseRecord[] => {
    const existing = localStore.getUniversityCourses(true);
    const existingNames = new Set(
      existing.map((c) => c.name.trim().toLowerCase())
    );
    let sortOrder = existing.reduce((acc, c) => Math.max(acc, c.sortOrder), -1);
    const created: UniversityCourseRecord[] = [];
    let lastTs = Date.now();

    for (const tpl of STARTER_UNIVERSITY_COURSES) {
      if (existingNames.has(tpl.name.toLowerCase())) continue;
      sortOrder += 1;
      lastTs = nextMonotonicTimestamp(lastTs);
      const record: UniversityCourseRecord = {
        id: createLocalId(),
        userId: userId || localStore.getActiveUserId(),
        name: tpl.name,
        color: tpl.color,
        sortOrder,
        isArchived: false,
        isDirty: true,
        deletedAt: null,
        createdAt: lastTs,
        updatedAt: lastTs,
      };
      localStore.upsertUniversityCourse(record);
      created.push(record);
    }

    if (created.length > 0) {
      notifyDatabaseChanged();
      triggerBackgroundSync();
    }
    return created;
  }, [userId]);

  const createEvaluation = useCallback(
    (input: CreateEvaluationInput): UniversityEvaluationRecord | null => {
      const cleanTitle = input.title.trim();
      if (!cleanTitle || !input.courseId) return null;

      const startDate = input.startDate.trim() || getTodayDateKey();
      const endDate =
        input.endDate.trim() && input.endDate.trim() >= startDate
          ? input.endDate.trim()
          : startDate;
      const reminderTime =
        input.reminderTime && isValidTimeHHmm(input.reminderTime)
          ? input.reminderTime.trim()
          : '09:00';
      const status: UniversityEvaluationStatus = input.status ?? 'pending';
      const now = nextMonotonicTimestamp();

      const sameCourseEvals = localStore
        .getUniversityEvaluations()
        .filter((ev) => ev.courseId === input.courseId);
      const maxOrder = sameCourseEvals.reduce(
        (acc, ev) => Math.max(acc, ev.sortOrder),
        -1
      );

      const record: UniversityEvaluationRecord = {
        id: createLocalId(),
        userId: userId || localStore.getActiveUserId(),
        courseId: input.courseId,
        title: cleanTitle,
        status,
        startDate,
        endDate,
        reminderEnabled:
          input.reminderEnabled !== undefined ? input.reminderEnabled : true,
        reminderTime,
        notifyLastDayEvening:
          input.notifyLastDayEvening !== undefined
            ? input.notifyLastDayEvening
            : true,
        timezone: getDeviceTimezone(),
        lastNotifiedDate: null,
        lastEveningNotifiedDate: null,
        notes: input.notes?.trim() || null,
        completedAt: status === 'completed' ? now : null,
        sortOrder: maxOrder + 1,
        isDirty: true,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      };

      localStore.upsertUniversityEvaluation(record);
      const course = localStore.getUniversityCourseById(record.courseId);
      syncNativeNotificationsForEval(record, course);

      notifyDatabaseChanged();
      triggerBackgroundSync();
      return record;
    },
    [userId]
  );

  const updateEvaluation = useCallback(
    (evaluationId: string, patch: UpdateEvaluationInput) => {
      const existing = localStore.getUniversityEvaluationById(evaluationId);
      if (!existing) return;

      const now = nextMonotonicTimestamp(existing.updatedAt);
      const nextStartDate = patch.startDate?.trim() || existing.startDate;
      const rawEndDate = patch.endDate?.trim() || existing.endDate;
      const nextEndDate =
        rawEndDate >= nextStartDate ? rawEndDate : nextStartDate;
      const nextReminderTime =
        patch.reminderTime && isValidTimeHHmm(patch.reminderTime)
          ? patch.reminderTime.trim()
          : existing.reminderTime || '09:00';
      const nextStatus = patch.status ?? existing.status;

      const scheduleChanged =
        nextStartDate !== existing.startDate ||
        nextEndDate !== existing.endDate ||
        nextReminderTime !== existing.reminderTime;

      const updated: UniversityEvaluationRecord = {
        ...existing,
        courseId: patch.courseId ?? existing.courseId,
        title:
          patch.title !== undefined
            ? patch.title.trim() || existing.title
            : existing.title,
        status: nextStatus,
        startDate: nextStartDate,
        endDate: nextEndDate,
        reminderEnabled:
          patch.reminderEnabled !== undefined
            ? patch.reminderEnabled
            : existing.reminderEnabled,
        reminderTime: nextReminderTime,
        notifyLastDayEvening:
          patch.notifyLastDayEvening !== undefined
            ? patch.notifyLastDayEvening
            : existing.notifyLastDayEvening,
        timezone: getDeviceTimezone(),
        lastNotifiedDate: scheduleChanged ? null : existing.lastNotifiedDate,
        lastEveningNotifiedDate: scheduleChanged
          ? null
          : existing.lastEveningNotifiedDate,
        notes:
          patch.notes !== undefined
            ? patch.notes?.trim() || null
            : existing.notes,
        completedAt:
          nextStatus === 'completed'
            ? (existing.completedAt ?? now)
            : null,
        isDirty: true,
        updatedAt: now,
      };

      localStore.upsertUniversityEvaluation(updated);
      const course = localStore.getUniversityCourseById(updated.courseId);
      syncNativeNotificationsForEval(updated, course);

      notifyDatabaseChanged();
      triggerBackgroundSync();
    },
    []
  );

  const setEvaluationStatus = useCallback(
    (evaluationId: string, nextStatus: UniversityEvaluationStatus) => {
      const existing = localStore.getUniversityEvaluationById(evaluationId);
      if (!existing || existing.status === nextStatus) return;

      const now = nextMonotonicTimestamp(existing.updatedAt);
      const updated: UniversityEvaluationRecord = {
        ...existing,
        status: nextStatus,
        completedAt: nextStatus === 'completed' ? now : null,
        isDirty: true,
        updatedAt: now,
      };

      localStore.upsertUniversityEvaluation(updated);
      const course = localStore.getUniversityCourseById(updated.courseId);
      syncNativeNotificationsForEval(updated, course);

      if (Platform.OS !== 'web') {
        void Haptics.impactAsync(
          nextStatus === 'completed'
            ? Haptics.ImpactFeedbackStyle.Medium
            : Haptics.ImpactFeedbackStyle.Light
        ).catch(() => {});
      }

      notifyDatabaseChanged();
      triggerBackgroundSync();
    },
    []
  );

  const cycleEvaluationStatus = useCallback(
    (evaluationId: string) => {
      const existing = localStore.getUniversityEvaluationById(evaluationId);
      if (!existing) return;
      setEvaluationStatus(evaluationId, getNextEvaluationStatus(existing.status));
    },
    [setEvaluationStatus]
  );

  const deleteEvaluation = useCallback((evaluationId: string) => {
    const existing = localStore.getUniversityEvaluationById(evaluationId);
    if (!existing) return;

    const now = nextMonotonicTimestamp(existing.updatedAt);
    localStore.updateUniversityEvaluation(evaluationId, {
      deletedAt: now,
      isDirty: true,
      updatedAt: now,
    });
    void cancelUniversityEvaluationNotifications(evaluationId);

    notifyDatabaseChanged();
    triggerBackgroundSync();
  }, []);

  return {
    todayKey,
    allCourses,
    activeCourses,
    archivedCourses,
    courseById,
    evaluations,
    activeEvaluations,
    courseSummaries,
    activeTodayEvaluations,
    stats,
    createCourse,
    updateCourse,
    toggleArchiveCourse,
    deleteCourse,
    seedStarterCourses,
    createEvaluation,
    updateEvaluation,
    setEvaluationStatus,
    cycleEvaluationStatus,
    deleteEvaluation,
  };
}
