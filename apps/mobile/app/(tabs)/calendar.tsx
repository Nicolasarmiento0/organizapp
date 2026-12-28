import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import type {
  TaskRecord,
  UniversityEvaluationRecord,
  WorkBlockRecord,
} from '@organiza/shared/schema';
import {
  countInclusiveDateSpanDays,
  isMultiDayWorkBlock,
  resolveEffectiveEndDateKey,
} from '@organiza/shared/shiftInitials';
import {
  AlarmSleep,
  ArrowRight,
  Calendar,
  Check,
  Circle,
  Flag,
  GraduationCap,
  Plus,
  Zap,
} from '../../src/components/icons';
import { formatExtraMinutesLabel } from '@organiza/shared/shiftTime';
import { resolveEffectivePayrollConfig } from '@organiza/shared/payrollPeriod';
import { LiquidGlassCard } from '../../src/components/glass/LiquidGlassCard';
import {
  ALERT_OPTIONS,
  CALENDAR_COLORS,
  CalendarEventModal,
  CalendarHeaderStrip,
  ShiftAdjustmentModal,
  ShiftPainterSheet,
  TimelineCanvas,
  UnscheduledTraySheet,
  formatDateHeadlineEs,
  hexWithAlpha,
  minutesToTime,
  snapMinutes,
  useCalendarSchedule,
  type CalendarViewMode,
  type ExternalDragPreview,
  type TimelineCanvasHandle,
} from '../../src/features/calendar';
import { MiniCalendarBento } from '../../src/features/dashboard';
import {
  ReminderEditorModal,
  SnoozeMenuModal,
  formatReminderClock,
  useRemindersManager,
  type ReminderEditorSavePayload,
  type SnoozePreset,
} from '../../src/features/reminders';
import {
  UniversityEvaluationModal,
  formatShortDateEs,
  isValidDateKey,
  resolveCoursePalette,
  useUniversityManager,
  type UniversityEvaluationSavePayload,
} from '../../src/features/university';
import { getTodayDateKey, localStore } from '../../src/db/client';
import { authClient, resolveActiveUserId } from '../../src/services/authClient';
import {
  iconMetrics,
  radii,
  shadows,
  spacing,
  typography,
} from '../../src/theme/tokens';
import { useTheme } from '../../src/theme/ThemeContext';
import {
  PlatformSafeAreaView,
  WEB_TAB_SAFE_EDGES,
  webOnlyStyle,
  webScreenSafeAreaStyle,
  webVerticalScrollStyle,
} from '../../src/utils/webSafeArea';

interface DragGhostState {
  task: TaskRecord;
  x: number;
  y: number;
  dropMinutes: number | null;
}

export default function CalendarScheduleScreen() {
  const { theme, isDark } = useTheme();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isDesktop = width >= 860;
  const canShowDual = width >= 960;

  const { data: session } = authClient.useSession();
  const activeUserId = resolveActiveUserId(session?.user?.id);
  const todayKey = getTodayDateKey();
  const params = useLocalSearchParams<{ date?: string }>();

  const {
    nowMinutes,
    selectedDateKey,
    selectedHoliday,
    setSelectedDateKey,
    calendarMonth,
    goToPrevMonth,
    goToNextMonth,
    goToToday,
    allWorkBlocks,
    allTasks,
    allUniversityCourses,
    allUniversityEvaluations,
    blocks,
    allDayBlocks,
    allDayReminders,
    allDayUniversityEvaluations,
    timedBlocks,
    timedReminders,
    overdueReminders,
    anchoredHabits,
    unscheduledTasks,
    liveNextUp,
    shiftTemplates,
    upcomingRestPeriods,
    lastRotation6x4State,
    legacyFutureShiftsCount,
    getDayActivityDots,
    getShiftBlockForDate,
    addWorkBlock,
    updateWorkBlock,
    removeWorkBlock,
    toggleReminderComplete,
    toggleUniversityEvaluationComplete,
    rescheduleReminderToSlot,
    scheduleUnscheduledTaskToSlot,
    bringOverdueReminderToNow,
    snoozeReminder,
    toggleCalendarHabit,
    seedDefaultShiftTemplatesIfEmpty,
    createShiftTemplate,
    updateShiftTemplate,
    deleteShiftTemplate,
    paintShiftOnDate,
    paintShiftOnWeekdays,
    applyRotation6x4Schedule,
    extendRotation6x4ByOneYear,
    migrateLegacyFutureShiftsToStandard,
    extendShiftOnDate,
    swapShiftOnDate,
    addExtraOrDoubleShift,
    revertShiftAdjustment,
    clearFutureShifts,
  } = useCalendarSchedule(todayKey, activeUserId);

  const effectiveOvertimeHourlyRate = useMemo(() => {
    const settings = localStore.getPayrollSettings(activeUserId);
    return resolveEffectivePayrollConfig(settings).effectiveOvertimeHourlyRate;
  }, [activeUserId, allWorkBlocks]);

  const { updateReminder, deleteReminder } = useRemindersManager(activeUserId);
  const { updateEvaluation, deleteEvaluation } =
    useUniversityManager(activeUserId);

  const lastAppliedParamDateRef = useRef<string | null>(null);
  useEffect(() => {
    const rawDate = typeof params.date === 'string' ? params.date.trim() : '';
    if (
      rawDate &&
      isValidDateKey(rawDate) &&
      lastAppliedParamDateRef.current !== rawDate
    ) {
      lastAppliedParamDateRef.current = rawDate;
      setSelectedDateKey(rawDate);
    }
  }, [params.date, setSelectedDateKey]);

  const timelineRef = useRef<TimelineCanvasHandle>(null);

  const [viewMode, setViewMode] = useState<CalendarViewMode>('month');
  const effectiveViewMode: CalendarViewMode =
    viewMode === 'dual' && !canShowDual ? 'month' : viewMode;

  const [isMonthExpanded, setIsMonthExpanded] = useState(false);

  const handleChangeViewMode = useCallback((mode: CalendarViewMode) => {
    setViewMode(mode);
    if (mode !== 'day') {
      setIsMonthExpanded(false);
    }
  }, []);
  const [isTrayOpen, setIsTrayOpen] = useState(false);
  const [isShiftPainterOpen, setIsShiftPainterOpen] = useState(false);
  const [shiftAdjustmentDateKey, setShiftAdjustmentDateKey] = useState<string | null>(
    null
  );

  const [eventModalVisible, setEventModalVisible] = useState(false);
  const [editingBlock, setEditingBlock] = useState<WorkBlockRecord | null>(null);
  const [modalInitialStart, setModalInitialStart] = useState('10:00');
  const [modalInitialEnd, setModalInitialEnd] = useState('11:00');

  const [snoozeTargetTask, setSnoozeTargetTask] = useState<TaskRecord | null>(
    null
  );
  const [editingReminder, setEditingReminder] = useState<TaskRecord | null>(
    null
  );
  const [editingUniversityEval, setEditingUniversityEval] =
    useState<UniversityEvaluationRecord | null>(null);
  const [dragGhost, setDragGhost] = useState<DragGhostState | null>(null);

  const [feedbackToast, setFeedbackToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = useCallback((message: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setFeedbackToast(message);
    toastTimerRef.current = setTimeout(() => {
      setFeedbackToast(null);
      toastTimerRef.current = null;
    }, 2600);
  }, []);

  const handleToggleMonth = useCallback((next?: boolean) => {
    setIsMonthExpanded((prev) => (typeof next === 'boolean' ? next : !prev));
  }, []);

  const openCreateModalAt = useCallback((startMinutes: number) => {
    const startClock = minutesToTime(startMinutes);
    const endClock = minutesToTime(Math.min(23 * 60 + 55, startMinutes + 60));
    setEditingBlock(null);
    setModalInitialStart(startClock);
    setModalInitialEnd(endClock);
    setEventModalVisible(true);
  }, []);

  const handleOpenNewEvent = useCallback(() => {
    const defaultStart =
      selectedDateKey === todayKey
        ? Math.min(22 * 60, snapMinutes(nowMinutes + 15, 15))
        : 9 * 60;
    openCreateModalAt(defaultStart);
  }, [nowMinutes, openCreateModalAt, selectedDateKey, todayKey]);

  const handleOpenEditBlock = useCallback((block: WorkBlockRecord) => {
    setEditingBlock(block);
    setEventModalVisible(true);
  }, []);

  const handleSaveEvent = useCallback(
    (payload: {
      id?: string;
      title: string;
      blockType: WorkBlockRecord['blockType'];
      dateKey: string;
      endDateKey: string | null;
      startTime: string;
      endTime: string;
      isAllDay: boolean;
      alertMinutesBefore: 0 | 15 | 60 | null;
      color: string | null;
      locationOrLink: string;
    }) => {
      const spanDays = payload.endDateKey
        ? countInclusiveDateSpanDays(payload.dateKey, payload.endDateKey)
        : 1;

      if (payload.id) {
        updateWorkBlock(payload.id, {
          title: payload.title,
          blockType: payload.blockType,
          dateKey: payload.dateKey,
          endDateKey: payload.endDateKey,
          startTime: payload.startTime,
          endTime: payload.endTime,
          isAllDay: payload.isAllDay,
          alertMinutesBefore: payload.alertMinutesBefore,
          color: payload.color,
          locationOrLink: payload.locationOrLink,
        });
        showToast(
          spanDays > 1
            ? `Evento actualizado · ${spanDays} días`
            : 'Bloque actualizado'
        );
      } else {
        addWorkBlock({
          title: payload.title,
          blockType: payload.blockType,
          dateKey: payload.dateKey,
          endDateKey: payload.endDateKey,
          startTime: payload.startTime,
          endTime: payload.endTime,
          isAllDay: payload.isAllDay,
          alertMinutesBefore: payload.alertMinutesBefore,
          color: payload.color,
          locationOrLink: payload.locationOrLink,
        });
        if (payload.dateKey !== selectedDateKey) {
          setSelectedDateKey(payload.dateKey);
        }
        const alertMeta = ALERT_OPTIONS.find(
          (a) => a.value === payload.alertMinutesBefore
        );
        if (spanDays > 1) {
          showToast(`Agendado · ${spanDays} días`);
        } else if (
          !payload.isAllDay &&
          payload.alertMinutesBefore !== null &&
          alertMeta
        ) {
          showToast(`Agendado · Alerta ${alertMeta.shortLabel.toLowerCase()}`);
        } else {
          showToast('Bloque agendado');
        }
      }
    },
    [addWorkBlock, selectedDateKey, setSelectedDateKey, showToast, updateWorkBlock]
  );

  const handleMoveBlock = useCallback(
    (blockId: string, newStartTime: string, newEndTime: string) => {
      updateWorkBlock(blockId, {
        startTime: newStartTime,
        endTime: newEndTime,
      });
      showToast(`Movido a ${newStartTime} – ${newEndTime}`);
    },
    [showToast, updateWorkBlock]
  );

  const handleResizeBlock = useCallback(
    (blockId: string, newEndTime: string) => {
      updateWorkBlock(blockId, { endTime: newEndTime });
      showToast(`Duración actualizada hasta ${newEndTime}`);
    },
    [showToast, updateWorkBlock]
  );

  const handleMoveReminder = useCallback(
    (taskId: string, newStartMinutes: number) => {
      rescheduleReminderToSlot(taskId, selectedDateKey, newStartMinutes);
      showToast(`Recordatorio movido a ${minutesToTime(newStartMinutes)}`);
    },
    [rescheduleReminderToSlot, selectedDateKey, showToast]
  );

  const handleBringOverdueToNow = useCallback(
    (taskId: string) => {
      bringOverdueReminderToNow(taskId);
      showToast('Recordatorio movido al bloque actual');
    },
    [bringOverdueReminderToNow, showToast]
  );

  const handleSelectSnooze = useCallback(
    (taskId: string, preset: SnoozePreset) => {
      const result = snoozeReminder(taskId, preset);
      if (result) {
        showToast(`Pospuesto para ${result.displayLabel}`);
      }
    },
    [showToast, snoozeReminder]
  );

  const handleSaveReminderModal = useCallback(
    (payload: ReminderEditorSavePayload) => {
      if (!editingReminder) return;
      updateReminder(editingReminder.id, {
        title: payload.title,
        notes: payload.notes || null,
        priority: payload.priority,
        isFlagged: payload.isFlagged,
        dueDate: payload.dueDate,
        reminderAt: payload.reminderAt,
        category: payload.reminderAt ? 'reminder' : editingReminder.category,
      });
      showToast('Recordatorio actualizado');
    },
    [editingReminder, showToast, updateReminder]
  );

  const handleSaveUniversityEvalModal = useCallback(
    (payload: UniversityEvaluationSavePayload) => {
      if (!editingUniversityEval) return;
      updateEvaluation(editingUniversityEval.id, payload);
      showToast(
        payload.status === 'completed'
          ? 'Evaluación completada · Avisos diarios detenidos'
          : `Evaluación "${payload.title}" actualizada`
      );
    },
    [editingUniversityEval, showToast, updateEvaluation]
  );

  const handleToggleUniversityComplete = useCallback(
    (evaluationId: string) => {
      const item = allDayUniversityEvaluations.find(
        (entry) => entry.evaluation.id === evaluationId
      );
      toggleUniversityEvaluationComplete(evaluationId);
      if (item) {
        const willComplete = item.evaluation.status !== 'completed';
        showToast(
          willComplete
            ? 'Evaluación completada · Avisos detenidos'
            : 'Evaluación reabierta'
        );
      }
    },
    [
      allDayUniversityEvaluations,
      showToast,
      toggleUniversityEvaluationComplete,
    ]
  );

  const handleQuickScheduleUnscheduled = useCallback(
    (task: TaskRecord, startMinutes: number) => {
      scheduleUnscheduledTaskToSlot(task.id, selectedDateKey, startMinutes, 60);
      timelineRef.current?.scrollToMinutes(startMinutes);
      showToast(`Programado a las ${minutesToTime(startMinutes)}`);
    },
    [scheduleUnscheduledTaskToSlot, selectedDateKey, showToast]
  );

  // Drag & drop desde la bandeja "Sin Programar" hacia la línea de tiempo
  const handleTrayDragStart = useCallback(
    (task: TaskRecord, absX: number, absY: number) => {
      const dropMinutes =
        timelineRef.current?.resolveDropMinute(absX, absY) ?? null;
      setDragGhost({ task, x: absX, y: absY, dropMinutes });
    },
    []
  );

  const handleTrayDragMove = useCallback((absX: number, absY: number) => {
    const dropMinutes =
      timelineRef.current?.resolveDropMinute(absX, absY) ?? null;
    setDragGhost((prev) =>
      prev ? { ...prev, x: absX, y: absY, dropMinutes } : null
    );
  }, []);

  const handleTrayDragEnd = useCallback(
    (task: TaskRecord, absX: number, absY: number) => {
      const dropMinutes =
        timelineRef.current?.resolveDropMinute(absX, absY) ?? null;
      setDragGhost(null);
      if (dropMinutes !== null) {
        scheduleUnscheduledTaskToSlot(task.id, selectedDateKey, dropMinutes, 60);
        showToast(`Programado a las ${minutesToTime(dropMinutes)}`);
      }
    },
    [scheduleUnscheduledTaskToSlot, selectedDateKey, showToast]
  );

  const externalDropPreview = useMemo<ExternalDragPreview | null>(() => {
    if (!dragGhost || dragGhost.dropMinutes === null) return null;
    return {
      title: dragGhost.task.title,
      startMinutes: dragGhost.dropMinutes,
      durationMinutes: 60,
    };
  }, [dragGhost]);

  const dockClearance = isDesktop
    ? 20
    : Math.max(insets.bottom, Platform.OS === 'ios' ? 16 : 12) + 74;

  const isWebMobile = Platform.OS === 'web' && !isDesktop;
  const webMobileTrayBottom =
    'calc(88px + max(14px, env(safe-area-inset-bottom, 0px)))';
  const webMobileScrollBottom = isTrayOpen
    ? 'calc(284px + env(safe-area-inset-bottom, 0px))'
    : 'calc(124px + env(safe-area-inset-bottom, 0px))';

  const daySummaryText = useMemo(() => {
    const parts: string[] = [];
    if (selectedHoliday) {
      parts.push(`Feriado: ${selectedHoliday.shortName}`);
    }
    parts.push(`${blocks.length} ${blocks.length === 1 ? 'bloque' : 'bloques'}`);
    if (allDayUniversityEvaluations.length > 0) {
      parts.push(
        `${allDayUniversityEvaluations.length} ${allDayUniversityEvaluations.length === 1 ? 'eval. U' : 'evals. U'}`
      );
    }
    parts.push(
      `${allDayReminders.length} ${allDayReminders.length === 1 ? 'aviso' : 'avisos'}`
    );
    parts.push(
      `${anchoredHabits.length} ${anchoredHabits.length === 1 ? 'hábito' : 'hábitos'}`
    );
    return parts.join(' · ');
  }, [
    allDayReminders.length,
    allDayUniversityEvaluations.length,
    anchoredHabits.length,
    blocks.length,
    selectedHoliday,
  ]);

  const monthPreviewBlocks = useMemo(
    () => [...allDayBlocks, ...timedBlocks],
    [allDayBlocks, timedBlocks]
  );

  const timelineElement = (
    <TimelineCanvas
      ref={timelineRef}
      selectedDateKey={selectedDateKey}
      todayKey={todayKey}
      nowMinutes={nowMinutes}
      liveNextUp={liveNextUp}
      holiday={selectedHoliday}
      allDayBlocks={allDayBlocks}
      allDayReminders={allDayReminders}
      allDayUniversityEvaluations={allDayUniversityEvaluations}
      timedBlocks={timedBlocks}
      timedReminders={timedReminders}
      overdueReminders={overdueReminders}
      anchoredHabits={anchoredHabits}
      externalDropPreview={externalDropPreview}
      bottomContentPadding={
        isWebMobile ? webMobileScrollBottom : dockClearance + (isTrayOpen ? 164 : 24)
      }
      onPressBlock={handleOpenEditBlock}
      onPressReminder={(task) => setEditingReminder(task)}
      onPressUniversityEvaluation={(ev) => setEditingUniversityEval(ev)}
      onToggleUniversityEvaluationComplete={handleToggleUniversityComplete}
      onMoveBlock={handleMoveBlock}
      onResizeBlock={handleResizeBlock}
      onLongPressEmptySlot={openCreateModalAt}
      onToggleReminderComplete={toggleReminderComplete}
      onMoveReminder={handleMoveReminder}
      onBringOverdueToNow={handleBringOverdueToNow}
      onOpenSnooze={(task) => setSnoozeTargetTask(task)}
      onToggleHabit={(habitId) => toggleCalendarHabit(habitId, selectedDateKey)}
    />
  );

  const isFullHeightMonthViewport = width >= 860 && height >= 720;
  const maxMonthPreviewRows = 6;
  const previewUniversityEvals = allDayUniversityEvaluations.slice(
    0,
    maxMonthPreviewRows
  );
  const remainingAfterUni = Math.max(
    0,
    maxMonthPreviewRows - previewUniversityEvals.length
  );
  const previewReminders = allDayReminders.slice(0, remainingAfterUni);
  const remainingAfterReminders = Math.max(
    0,
    remainingAfterUni - previewReminders.length
  );
  const previewBlocks = monthPreviewBlocks.slice(0, remainingAfterReminders);
  const totalPreviewItems =
    allDayUniversityEvaluations.length +
    allDayReminders.length +
    monthPreviewBlocks.length;

  return (
    <PlatformSafeAreaView
      style={[
        styles.safeArea,
        { backgroundColor: theme.canvas },
        webScreenSafeAreaStyle,
      ]}
      edges={WEB_TAB_SAFE_EDGES}
    >
      <View
        style={[
          styles.stageContainer,
          {
            maxWidth: effectiveViewMode === 'day' ? 960 : 1260,
            paddingHorizontal: isDesktop ? spacing.md : spacing.lg,
          },
        ]}
      >
        <CalendarHeaderStrip
          selectedDateKey={selectedDateKey}
          todayKey={todayKey}
          viewMode={effectiveViewMode}
          canShowDual={canShowDual}
          onChangeViewMode={handleChangeViewMode}
          daySummaryText={daySummaryText}
          isMonthExpanded={isMonthExpanded}
          onToggleMonthExpanded={handleToggleMonth}
          onSelectDate={(key) => {
            setSelectedDateKey(key);
          }}
          getDayActivityDots={getDayActivityDots}
          unscheduledCount={unscheduledTasks.length}
          isTrayOpen={isTrayOpen}
          onToggleTray={() => setIsTrayOpen((prev) => !prev)}
          onOpenShiftPainter={() => setIsShiftPainterOpen(true)}
          onOpenNewEvent={handleOpenNewEvent}
        />

        {effectiveViewMode === 'dual' ? (
          <View style={styles.dualRow}>
            <ScrollView
              style={[styles.dualCalendarCol, webVerticalScrollStyle]}
              contentContainerStyle={styles.dualCalendarScrollContent}
              showsVerticalScrollIndicator={false}
            >
              <MiniCalendarBento
                calendarMonth={calendarMonth}
                selectedDateKey={selectedDateKey}
                todayKey={todayKey}
                allWorkBlocks={allWorkBlocks}
                tasks={allTasks}
                universityCourses={allUniversityCourses}
                universityEvaluations={allUniversityEvaluations}
                onSelectDate={setSelectedDateKey}
                onPrevMonth={goToPrevMonth}
                onNextMonth={goToNextMonth}
                onGoToday={goToToday}
                fillHeight
                style={styles.monthFillCard}
              />
            </ScrollView>
            <View style={styles.dualTimelineCol}>{timelineElement}</View>
          </View>
        ) : effectiveViewMode === 'month' ? (
          isFullHeightMonthViewport ? (
            <MiniCalendarBento
              calendarMonth={calendarMonth}
              selectedDateKey={selectedDateKey}
              todayKey={todayKey}
              allWorkBlocks={allWorkBlocks}
              tasks={allTasks}
              universityCourses={allUniversityCourses}
              universityEvaluations={allUniversityEvaluations}
              onSelectDate={setSelectedDateKey}
              onPrevMonth={goToPrevMonth}
              onNextMonth={goToNextMonth}
              onGoToday={goToToday}
              onOpenFullCalendar={() => handleChangeViewMode('day')}
              fillHeight
              style={[
                styles.monthFillCard,
                { marginBottom: isDesktop ? spacing.md : dockClearance },
              ]}
            />
          ) : (
            <ScrollView
              style={webVerticalScrollStyle}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={[
                styles.monthScrollContent,
                isWebMobile
                  ? webOnlyStyle({ paddingBottom: webMobileScrollBottom })
                  : { paddingBottom: dockClearance + (isTrayOpen ? 164 : 20) },
              ]}
            >
              <MiniCalendarBento
                calendarMonth={calendarMonth}
                selectedDateKey={selectedDateKey}
                todayKey={todayKey}
                allWorkBlocks={allWorkBlocks}
                tasks={allTasks}
                universityCourses={allUniversityCourses}
                universityEvaluations={allUniversityEvaluations}
                onSelectDate={setSelectedDateKey}
                onPrevMonth={goToPrevMonth}
                onNextMonth={goToNextMonth}
                onGoToday={goToToday}
                onOpenFullCalendar={() => handleChangeViewMode('day')}
                fillHeight={false}
              />

              <LiquidGlassCard
                variant="glass"
                intensity={72}
                style={styles.dayPreviewCard}
                contentStyle={styles.dayPreviewContent}
              >
                <View style={styles.dayPreviewHeader}>
                  <View style={styles.dayPreviewTitleCol}>
                    <Text
                      style={[
                        styles.dayPreviewTitle,
                        { color: theme.textPrimary },
                      ]}
                    >
                      {formatDateHeadlineEs(selectedDateKey, todayKey)}
                    </Text>
                    <Text
                      style={[
                        styles.dayPreviewSub,
                        { color: theme.textSecondary },
                      ]}
                    >
                      {daySummaryText}
                    </Text>
                  </View>

                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Pressable
                      onPress={() => setShiftAdjustmentDateKey(selectedDateKey)}
                      style={[
                        styles.dayPreviewActionBtn,
                        {
                          backgroundColor: theme.pillBg,
                          borderColor: theme.glassBorder,
                        },
                      ]}
                    >
                      <Zap
                        size={12}
                        color={CALENDAR_COLORS.coral}
                        strokeWidth={2.2}
                      />
                      <Text
                        style={[
                          styles.dayPreviewActionText,
                          { color: theme.textPrimary },
                        ]}
                        numberOfLines={1}
                      >
                        + Extra
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => handleChangeViewMode('day')}
                      style={[
                        styles.dayPreviewActionBtn,
                        {
                          backgroundColor: CALENDAR_COLORS.coralSoft,
                          borderColor: CALENDAR_COLORS.coralBorder,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.dayPreviewActionText,
                          { color: CALENDAR_COLORS.coral },
                        ]}
                        numberOfLines={1}
                        ellipsizeMode="tail"
                      >
                        Ver Agenda
                      </Text>
                      <ArrowRight
                        size={13}
                        color={CALENDAR_COLORS.coral}
                        strokeWidth={2.3}
                      />
                    </Pressable>
                  </View>
                </View>

                {selectedHoliday ? (
                  <View
                    style={[
                      styles.dayPreviewRow,
                      {
                        backgroundColor: isDark
                          ? 'rgba(239, 68, 68, 0.16)'
                          : 'rgba(239, 68, 68, 0.08)',
                        borderColor: isDark
                          ? 'rgba(248, 113, 113, 0.4)'
                          : 'rgba(220, 38, 38, 0.28)',
                      },
                    ]}
                  >
                    <Flag
                      size={14}
                      color={isDark ? '#FDA4AF' : '#DC2626'}
                      strokeWidth={2.2}
                    />
                    <Text
                      style={[
                        styles.dayPreviewRowTitle,
                        { color: isDark ? '#FECDD3' : '#991B1B' },
                      ]}
                      numberOfLines={1}
                    >
                      {selectedHoliday.name}
                    </Text>
                    <View
                      style={[
                        styles.dayPreviewTimePill,
                        {
                          backgroundColor: selectedHoliday.irrenunciable
                            ? '#DC2626'
                            : isDark
                              ? 'rgba(248, 113, 113, 0.24)'
                              : 'rgba(220, 38, 38, 0.14)',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.dayPreviewTimeText,
                          {
                            color: selectedHoliday.irrenunciable
                              ? '#FFFFFF'
                              : isDark
                                ? '#FECDD3'
                                : '#B91C1C',
                          },
                        ]}
                      >
                        {selectedHoliday.irrenunciable
                          ? 'Irrenunciable'
                          : 'Feriado CL'}
                      </Text>
                    </View>
                  </View>
                ) : null}

                {totalPreviewItems === 0 ? (
                  <Pressable
                    onPress={handleOpenNewEvent}
                    style={[
                      styles.dayPreviewEmptyBtn,
                      {
                        borderColor: theme.glassBorderStrong,
                        backgroundColor: theme.cardElevated,
                      },
                    ]}
                  >
                    <Plus
                      size={14}
                      color={theme.textSecondary}
                      strokeWidth={2.2}
                    />
                    <Text
                      style={[
                        styles.dayPreviewEmptyText,
                        { color: theme.textSecondary },
                      ]}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                    >
                      Sin eventos programados · Toca para agendar
                    </Text>
                  </Pressable>
                ) : (
                  <View style={styles.dayPreviewList}>
                    {/* 1. Evaluaciones de Universidad vigentes en este día */}
                    {previewUniversityEvals.map((item) => {
                      const pal = resolveCoursePalette(item.course.color, isDark);
                      const isDone = item.evaluation.status === 'completed';
                      const isDeadline = item.isEndDay && !isDone;
                      const effectiveEndDate =
                        item.evaluation.endDate >= item.evaluation.startDate
                          ? item.evaluation.endDate
                          : item.evaluation.startDate;
                      const badgeText = isDone
                        ? 'Realizada'
                        : isDeadline
                          ? 'Cierra hoy'
                          : `Hasta ${formatShortDateEs(effectiveEndDate)}`;

                      return (
                        <Pressable
                          key={`uni-${item.evaluation.id}`}
                          onPress={() => setEditingUniversityEval(item.evaluation)}
                          style={[
                            styles.dayPreviewRow,
                            {
                              backgroundColor: isDone
                                ? theme.cardElevated
                                : pal.columnBg,
                              borderColor: isDeadline
                                ? CALENDAR_COLORS.coral
                                : pal.columnBorder,
                            },
                            isDone && { opacity: 0.65 },
                          ]}
                        >
                          <Pressable
                            onPress={(e) => {
                              e.stopPropagation();
                              handleToggleUniversityComplete(item.evaluation.id);
                            }}
                            hitSlop={8}
                          >
                            {isDone ? (
                              <Check
                                size={15}
                                color={CALENDAR_COLORS.habitEmerald}
                                strokeWidth={2.4}
                              />
                            ) : (
                              <GraduationCap
                                size={15}
                                color={isDeadline ? CALENDAR_COLORS.coral : pal.swatch}
                                strokeWidth={2}
                              />
                            )}
                          </Pressable>

                          <View style={styles.dayPreviewTitleWrap}>
                            <Text
                              style={[
                                styles.dayPreviewRowTitle,
                                { color: theme.textPrimary },
                                isDone && {
                                  textDecorationLine: 'line-through',
                                  color: theme.textMuted,
                                },
                              ]}
                              numberOfLines={1}
                            >
                              {item.evaluation.title}
                            </Text>
                            <Text
                              style={[
                                styles.dayPreviewCourseSub,
                                { color: pal.pillText },
                              ]}
                              numberOfLines={1}
                            >
                              {item.course.name}
                            </Text>
                          </View>

                          <View
                            style={[
                              styles.dayPreviewTimePill,
                              {
                                backgroundColor: isDeadline
                                  ? CALENDAR_COLORS.coral
                                  : pal.pillBg,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.dayPreviewTimeText,
                                {
                                  color: isDeadline ? '#FFFFFF' : pal.pillText,
                                },
                              ]}
                            >
                              {badgeText}
                            </Text>
                          </View>
                        </Pressable>
                      );
                    })}

                    {/* 2. Todos los recordatorios del día (con hora o todo el día) */}
                    {previewReminders.map((task) => {
                      const clock = formatReminderClock(task.reminderAt);
                      return (
                        <Pressable
                          key={`rem-${task.id}`}
                          onPress={() => setEditingReminder(task)}
                          style={[
                            styles.dayPreviewRow,
                            {
                              backgroundColor: theme.cardElevated,
                              borderColor: theme.glassBorder,
                            },
                          ]}
                        >
                          <Pressable
                            onPress={(e) => {
                              e.stopPropagation();
                              toggleReminderComplete(task.id);
                            }}
                            hitSlop={8}
                          >
                            {task.isCompleted ? (
                              <Check
                                size={15}
                                color={CALENDAR_COLORS.habitEmerald}
                                strokeWidth={2.4}
                              />
                            ) : (
                              <Circle
                                size={15}
                                color={CALENDAR_COLORS.reminderCoral}
                                strokeWidth={2}
                              />
                            )}
                          </Pressable>

                          <Text
                            style={[
                              styles.dayPreviewRowTitle,
                              { color: theme.textPrimary },
                              task.isCompleted && {
                                textDecorationLine: 'line-through',
                                color: theme.textMuted,
                              },
                            ]}
                            numberOfLines={1}
                          >
                            {task.title}
                          </Text>

                          {task.isFlagged && !task.isCompleted ? (
                            <Flag
                              size={11}
                              color={CALENDAR_COLORS.reminderCoral}
                              strokeWidth={2}
                            />
                          ) : null}

                          <View
                            style={[
                              styles.dayPreviewTimePill,
                              {
                                backgroundColor:
                                  CALENDAR_COLORS.reminderCoralSoft,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.dayPreviewTimeText,
                                { color: CALENDAR_COLORS.reminderCoral },
                              ]}
                            >
                              {clock ?? 'Todo el día'}
                            </Text>
                          </View>
                        </Pressable>
                      );
                    })}

                    {/* 3. Bloques y turnos programados del día */}
                    {previewBlocks.map((blk) => {
                      const isMulti = isMultiDayWorkBlock(blk);
                      const effEnd = resolveEffectiveEndDateKey(
                        blk.dateKey,
                        blk.endDateKey
                      );
                      const spanDays = isMulti
                        ? countInclusiveDateSpanDays(blk.dateKey, effEnd)
                        : 1;
                      const timeText = isMulti
                        ? `${formatShortDateEs(blk.dateKey)} – ${formatShortDateEs(effEnd)} · ${spanDays}d`
                        : blk.isAllDay
                          ? 'Todo el día'
                          : blk.isOvernightContinuation
                            ? `00:00–${blk.endTime}`
                            : `${blk.startTime}–${blk.endTime}`;
                      return (
                        <Pressable
                          key={
                            blk.isOvernightContinuation
                              ? `${blk.id}-cont`
                              : blk.id
                          }
                          onPress={() => handleOpenEditBlock(blk)}
                          style={[
                            styles.dayPreviewRow,
                            {
                              backgroundColor: theme.cardElevated,
                              borderColor: theme.glassBorder,
                            },
                          ]}
                        >
                          <View
                            style={[
                              styles.dayPreviewDot,
                              { backgroundColor: blk.accentColor },
                            ]}
                          />
                          <Text
                            style={[
                              styles.dayPreviewRowTitle,
                              { color: theme.textPrimary },
                            ]}
                            numberOfLines={1}
                          >
                            {blk.title}
                            {blk.extraMinutes > 0
                              ? ` · ${formatExtraMinutesLabel(blk.extraMinutes)}`
                              : ''}
                          </Text>
                          <View
                            style={[
                              styles.dayPreviewTimePill,
                              {
                                backgroundColor: hexWithAlpha(
                                  blk.accentColor,
                                  isDark ? 0.24 : 0.14
                                ),
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.dayPreviewTimeText,
                                {
                                  color: isDark
                                    ? theme.textPrimary
                                    : blk.accentColor,
                                },
                              ]}
                            >
                              {timeText}
                            </Text>
                          </View>
                        </Pressable>
                      );
                    })}

                    {totalPreviewItems > maxMonthPreviewRows ? (
                      <Pressable
                        onPress={() => handleChangeViewMode('day')}
                        style={styles.dayPreviewMoreBtn}
                      >
                        <Text
                          style={[
                            styles.dayPreviewMoreText,
                            { color: CALENDAR_COLORS.coral },
                          ]}
                        >
                          Ver {totalPreviewItems - maxMonthPreviewRows} más en Agenda
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                )}
              </LiquidGlassCard>
            </ScrollView>
          )
        ) : (
          timelineElement
        )}
      </View>

      {/* Bandeja Desplegable de "Sin Programar" */}
      <UnscheduledTraySheet
        visible={isTrayOpen}
        tasks={unscheduledTasks}
        blocksOnDate={blocks}
        nowMinutes={nowMinutes}
        bottomOffset={isWebMobile ? webMobileTrayBottom : dockClearance}
        onClose={() => setIsTrayOpen(false)}
        onQuickScheduleTask={handleQuickScheduleUnscheduled}
        onDragStart={handleTrayDragStart}
        onDragMove={handleTrayDragMove}
        onDragEnd={handleTrayDragEnd}
      />

      {/* Ghost flotante al arrastrar desde Sin Programar */}
      {dragGhost ? (
        <View
          pointerEvents="none"
          style={[
            styles.ghostPill,
            {
              left: Math.max(12, dragGhost.x - 95),
              top: Math.max(12, dragGhost.y - 42),
              backgroundColor: theme.cardElevated,
              borderColor: CALENDAR_COLORS.coral,
            },
          ]}
        >
          <Calendar
            size={14}
            color={CALENDAR_COLORS.coral}
            strokeWidth={2}
          />
          <View style={styles.ghostTextCol}>
            <Text
              style={[styles.ghostTitle, { color: theme.textPrimary }]}
              numberOfLines={1}
            >
              {dragGhost.task.title}
            </Text>
            <Text
              style={[styles.ghostSub, { color: CALENDAR_COLORS.coral }]}
            >
              {dragGhost.dropMinutes !== null
                ? `Soltar a las ${minutesToTime(dragGhost.dropMinutes)}`
                : 'Arrastra sobre la línea de tiempo'}
            </Text>
          </View>
        </View>
      ) : null}

      {/* Modal de Creación / Edición Rápida de Eventos y Bloques */}
      <CalendarEventModal
        visible={eventModalVisible}
        dateKey={selectedDateKey}
        editingBlock={editingBlock}
        initialStartTime={modalInitialStart}
        initialEndTime={modalInitialEnd}
        onClose={() => setEventModalVisible(false)}
        onSave={handleSaveEvent}
        onDelete={(blockId) => {
          removeWorkBlock(blockId);
          showToast('Bloque eliminado');
        }}
        onOpenShiftAdjustment={(dk) => setShiftAdjustmentDateKey(dk)}
      />

      {/* Modal de Turnos Extras y Modificaciones de Jornada */}
      <ShiftAdjustmentModal
        visible={Boolean(shiftAdjustmentDateKey)}
        initialDateKey={shiftAdjustmentDateKey ?? selectedDateKey}
        todayKey={todayKey}
        allWorkBlocks={allWorkBlocks}
        overtimeHourlyRate={effectiveOvertimeHourlyRate}
        onExtendShift={(input) => {
          const ok = extendShiftOnDate(input);
          if (ok) {
            showToast(
              `Jornada extendida (${formatExtraMinutesLabel(input.extraMinutes)})`
            );
          }
          return ok;
        }}
        onSwapShift={(input) => {
          const ok = swapShiftOnDate(input);
          if (ok) {
            showToast(
              input.extraMinutes && input.extraMinutes > 0
                ? `Turno cambiado + ${formatExtraMinutesLabel(input.extraMinutes)}`
                : `Turno cambiado a ${input.newTitle}`
            );
          }
          return ok;
        }}
        onAddExtraOrDoubleShift={(input) => {
          const created = addExtraOrDoubleShift(input);
          showToast(
            `${input.kind === 'double_shift' ? 'Doble turno' : 'Turno extra'} guardado (${formatExtraMinutesLabel(created.extraMinutes)})`
          );
          return created;
        }}
        onRevertShift={(blockId) => {
          const ok = revertShiftAdjustment(blockId);
          if (ok) showToast('Ajuste de turno revertido');
          return ok;
        }}
        onClose={() => setShiftAdjustmentDateKey(null)}
      />

      {/* Pintor de Turnos de Trabajo (1-Tap Shift Painter & Bloque 6x4) */}
      <ShiftPainterSheet
        visible={isShiftPainterOpen}
        selectedDateKey={selectedDateKey}
        todayKey={todayKey}
        templates={shiftTemplates}
        upcomingRestPeriods={upcomingRestPeriods}
        allWorkBlocks={allWorkBlocks}
        lastRotation6x4State={lastRotation6x4State}
        legacyFutureShiftsCount={legacyFutureShiftsCount}
        overtimeHourlyRate={effectiveOvertimeHourlyRate}
        getShiftBlockForDate={getShiftBlockForDate}
        onSeedDefaults={seedDefaultShiftTemplatesIfEmpty}
        onCreateTemplate={createShiftTemplate}
        onUpdateTemplate={updateShiftTemplate}
        onDeleteTemplate={deleteShiftTemplate}
        onPaintDay={paintShiftOnDate}
        onPaintWeekdays={paintShiftOnWeekdays}
        onApplyRotation6x4={(config) => {
          const res = applyRotation6x4Schedule(config);
          const extraMsg =
            res.preservedExtrasCount > 0
              ? ` · ${res.preservedExtrasCount} extras conservados`
              : '';
          showToast(
            `Bloque 6×4 agregado · ${res.createdShifts} turnos · ${res.createdRestDays} libres${extraMsg}`
          );
          return res;
        }}
        onExtendRotation6x4ByOneYear={(config) => {
          const res = extendRotation6x4ByOneYear(config);
          if (res.ok) {
            showToast(
              `Alargado +1 año (${res.startDateKey} → ${res.endDateKey}) · ${res.createdShifts} turnos`
            );
          } else {
            showToast('No se encontró un bloque 6×4 previo para alargar');
          }
          return res;
        }}
        onMigrateLegacyFutureShifts={() => {
          const count = migrateLegacyFutureShiftsToStandard();
          showToast(
            count > 0
              ? `${count} turnos futuros actualizados a 08–16 / 16–00 / 00–08`
              : 'Todos los turnos futuros ya están actualizados'
          );
          return count;
        }}
        onOpenShiftAdjustment={(dk) => setShiftAdjustmentDateKey(dk)}
        onRevertShiftAdjustment={(blockId) => {
          const ok = revertShiftAdjustment(blockId);
          if (ok) showToast('Ajuste de turno revertido');
          return ok;
        }}
        onClearFutureShifts={(startKey, horizon) => {
          const cleared = clearFutureShifts(startKey, horizon);
          showToast(
            cleared > 0
              ? `Se limpiaron ${cleared} registros`
              : 'No había turnos por limpiar'
          );
          return cleared;
        }}
        onJumpToDate={(dateKey) => setSelectedDateKey(dateKey)}
        onClose={() => setIsShiftPainterOpen(false)}
      />

      {/* Modal Posponer Recordatorio */}
      <SnoozeMenuModal
        visible={Boolean(snoozeTargetTask)}
        task={snoozeTargetTask}
        onClose={() => setSnoozeTargetTask(null)}
        onSelectPreset={handleSelectSnooze}
      />

      {/* Modal Edición Rápida de Recordatorio desde Calendario */}
      <ReminderEditorModal
        visible={Boolean(editingReminder)}
        task={editingReminder}
        defaultDueDate={selectedDateKey}
        onClose={() => setEditingReminder(null)}
        onSave={handleSaveReminderModal}
        onDelete={(taskId) => {
          deleteReminder(taskId);
          setEditingReminder(null);
          showToast('Recordatorio eliminado');
        }}
      />

      {/* Modal Edición Rápida de Evaluación Universitaria desde Calendario */}
      <UniversityEvaluationModal
        visible={Boolean(editingUniversityEval)}
        courses={allUniversityCourses}
        evaluation={editingUniversityEval}
        defaultCourseId={editingUniversityEval?.courseId ?? null}
        defaultDateKey={selectedDateKey}
        onClose={() => setEditingUniversityEval(null)}
        onSave={handleSaveUniversityEvalModal}
        onDelete={(evalId) => {
          deleteEvaluation(evalId);
          setEditingUniversityEval(null);
          showToast('Evaluación eliminada');
        }}
      />

      {/* Toast flotante de confirmación */}
      {feedbackToast ? (
        <View
          pointerEvents="none"
          style={[
            styles.toastWrapper,
            isWebMobile
              ? webOnlyStyle({
                  position: 'fixed',
                  bottom:
                    'calc(96px + max(14px, env(safe-area-inset-bottom, 0px)))',
                })
              : { bottom: dockClearance + 12 },
          ]}
        >
          <LiquidGlassCard
            variant="floating"
            intensity={85}
            noPadding
            style={[
              styles.toastPill,
              { borderColor: CALENDAR_COLORS.coralBorder },
            ]}
            contentStyle={styles.toastContent}
          >
            <AlarmSleep
              size={14}
              color={CALENDAR_COLORS.coral}
              strokeWidth={iconMetrics.strokeWidth}
            />
            <Text style={[styles.toastText, { color: theme.textPrimary }]}>
              {feedbackToast}
            </Text>
          </LiquidGlassCard>
        </View>
      ) : null}
    </PlatformSafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    minHeight: 0,
    overflow: 'hidden',
  },
  stageContainer: {
    flex: 1,
    minHeight: 0,
    minWidth: 0,
    width: '100%',
    maxWidth: 960,
    alignSelf: 'center',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
  dualRow: {
    flex: 1,
    minHeight: 0,
    flexDirection: 'row',
    gap: spacing.md,
  },
  dualCalendarCol: {
    flex: 1.08,
    minWidth: 0,
    minHeight: 0,
  },
  dualCalendarScrollContent: {
    flexGrow: 1,
    paddingBottom: spacing.md,
  },
  dualTimelineCol: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
  },
  monthFillCard: {
    flex: 1,
    minHeight: 0,
  },
  monthScrollContent: {
    gap: spacing.sm,
  },
  dayPreviewCard: {
    borderRadius: radii.lg,
  },
  dayPreviewContent: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  dayPreviewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  dayPreviewTitleCol: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  dayPreviewTitle: {
    fontSize: 15,
    ...typography.cardTitle,
  },
  dayPreviewSub: {
    fontSize: 12,
    ...typography.bodyMedium,
  },
  dayPreviewActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 30,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    borderWidth: 1,
    flexShrink: 0,
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  dayPreviewActionText: {
    fontSize: 11,
    flexShrink: 1,
    minWidth: 0,
    ...typography.bodyBold,
  },
  dayPreviewEmptyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: radii.md,
    paddingVertical: 14,
    paddingHorizontal: spacing.md,
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  dayPreviewEmptyText: {
    fontSize: 12,
    flexShrink: 1,
    minWidth: 0,
    ...typography.bodyMedium,
  },
  dayPreviewList: {
    gap: 6,
  },
  dayPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: radii.squircle,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  dayPreviewDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    flexShrink: 0,
  },
  dayPreviewRowTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 13,
    ...typography.bodySemiBold,
  },
  dayPreviewTitleWrap: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  dayPreviewCourseSub: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  dayPreviewTimePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
    flexShrink: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  dayPreviewTimeText: {
    fontSize: 11,
    fontVariant: ['tabular-nums'],
    ...typography.bodyBold,
  },
  dayPreviewMoreBtn: {
    alignItems: 'center',
    paddingVertical: 4,
  },
  dayPreviewMoreText: {
    fontSize: 12,
    ...typography.bodySemiBold,
  },
  ghostPill: {
    position: 'absolute',
    width: 196,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radii.md,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    zIndex: 120,
    ...shadows.floatingDock,
  },
  ghostTextCol: {
    flex: 1,
    gap: 1,
  },
  ghostTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  ghostSub: {
    fontSize: 10,
    fontWeight: '700',
  },
  toastWrapper: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    alignItems: 'center',
    zIndex: 90,
  },
  toastPill: {
    borderRadius: radii.pill,
  },
  toastContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
  },
  toastText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
