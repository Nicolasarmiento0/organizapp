import React, { useEffect, useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  Calendar,
  Check,
  CheckSquare,
  Circle,
  Clock,
  FileText,
  Flame,
  Lock,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Trophy,
  User,
  X,
} from '../../src/components/icons';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import {
  glassMotion,
  iconMetrics,
  radii,
  spacing,
  typography,
  type MacModuleType,
} from '../../src/theme/tokens';
import { useTheme } from '../../src/theme/ThemeContext';
import { LiquidGlassCard } from '../../src/components/glass/LiquidGlassCard';
import { LiquidGlassBubble } from '../../src/components/glass/LiquidGlassBubble';
import { MacIconBadge } from '../../src/components/glass/MacIconBadge';
import { AppLogo } from '../../src/components/brand/AppLogo';
import { useQuickCapture } from '../../src/components/glass/QuickCaptureContext';
import { useAccountSheet } from '../../src/components/auth/AccountSheet';
import {
  MiniCalendarBento,
  MonthlyReportBento,
  MonthlyReportDetailModal,
  PayrollSettingsModal,
  ProgressRing,
  useDashboardData,
  useMonthlyReports,
} from '../../src/features/dashboard';
import {
  ShiftAdjustmentModal,
  useCalendarSchedule,
} from '../../src/features/calendar';
import {
  AnimatedBadgeMedallion,
  BinaryHabitDayPickerModal,
  DashboardHabitMiniRow,
  replayBadgeCelebration,
  resolveBadgeIcon,
} from '../../src/features/habits';
import {
  getNoteDisplayTitle,
  getNotePreviewText,
  getVisibleNoteTags,
  hasCustomNoteTitle,
  insertNotePageOfflineFirst,
  instantiateNoteTemplate,
  isNotePinLocked,
  normalizeEditableNoteTitle,
  resolveNoteIcon,
  type NoteTemplateId,
} from '../../src/features/notes';
import { getPriorityLabel } from '../../src/features/reminders';
import {
  subscribeSyncStatus,
  syncWithCloudflareD1,
  type SyncStatusSnapshot,
} from '../../src/db/sync';
import {
  authClient,
  getUserInitials,
  resolveActiveUserId,
} from '../../src/services/authClient';
import {
  PlatformSafeAreaView,
  WEB_TAB_SAFE_EDGES,
  webMobileDockScrollPaddingStyle,
  webScreenSafeAreaStyle,
  webVerticalScrollStyle,
} from '../../src/utils/webSafeArea';

type ActivityFilter = 'all' | 'calendar' | 'reminders';

function formatHeaderDate(): string {
  try {
    const raw = new Intl.DateTimeFormat('es-ES', {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
    }).format(new Date());
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  } catch {
    return 'Hoy';
  }
}

function formatAlertClock(epochMs?: number | null): string | null {
  if (!epochMs) return null;
  try {
    return new Date(epochMs).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return null;
  }
}

function parseFirstTag(tagsJson: string): string {
  const visible = getVisibleNoteTags(tagsJson);
  return visible[0] ?? 'Nota';
}

interface ModuleCardItem {
  key: MacModuleType;
  title: string;
  subtitle: string;
  stat: string;
  icon: typeof Calendar;
  route:
  | '/(tabs)/calendar'
  | '/(tabs)/reminders'
  | '/(tabs)/habits'
  | '/(tabs)/notes';
}

const ModuleTileInner: React.FC<{ mod: ModuleCardItem; hovered: boolean }> = ({
  mod,
  hovered,
}) => {
  const { theme } = useTheme();
  const reducedMotion = useReducedMotion();
  const hoverVal = useSharedValue(0);

  useEffect(() => {
    hoverVal.value = withSpring(hovered ? 1 : 0, glassMotion.bubbleSpring);
  }, [hovered, hoverVal]);

  const badgeAnimatedStyle = useAnimatedStyle(() => {
    if (reducedMotion) return {};
    return {
      transform: [{ scale: 1 + hoverVal.value * 0.08 }],
    };
  }, [reducedMotion]);

  const arrowAnimatedStyle = useAnimatedStyle(() => {
    if (reducedMotion) return {};
    return {
      transform: [
        { translateX: hoverVal.value * 2.5 },
        { translateY: hoverVal.value * -2.5 },
      ],
    };
  }, [reducedMotion]);

  return (
    <>
      <View style={styles.moduleTileTop}>
        <Animated.View style={badgeAnimatedStyle}>
          <MacIconBadge
            icon={mod.icon}
            module={mod.key}
            containerSize={36}
            size={18}
          />
        </Animated.View>
        <Animated.View style={arrowAnimatedStyle}>
          <ArrowUpRight
            size={16}
            color={hovered ? theme.accentPrimaryLink : theme.textMuted}
            strokeWidth={2}
          />
        </Animated.View>
      </View>
      <View style={styles.moduleTileText}>
        <Text style={[styles.moduleTileTitle, { color: theme.textPrimary }]}>
          {mod.title}
        </Text>
        <View style={styles.moduleTileBottomRow}>
          <Text
            style={[styles.moduleTileSub, { color: theme.textSecondary }]}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {mod.subtitle}
          </Text>
          <Text
            style={[styles.moduleTileStat, { color: theme.textPrimary }]}
            numberOfLines={1}
          >
            {mod.stat}
          </Text>
        </View>
      </View>
    </>
  );
};

export default function DashboardBentoScreen() {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 960;
  const hasDesktopRail = width >= 860;
  const hasWebTopNav = Platform.OS === 'web' && hasDesktopRail;
  const isTabletOrWide = width >= 640;

  const { theme } = useTheme();
  const { openQuickCapture } = useQuickCapture();
  const { openAccountSheet } = useAccountSheet();
  const router = useRouter();
  const { data: session } = authClient.useSession();
  const activeUserId = resolveActiveUserId(session?.user?.id);

  const {
    todayKey,
    selectedDateKey,
    setSelectedDateKey,
    calendarMonth,
    goToPrevMonth,
    goToNextMonth,
    goToToday,
    activeDaysInMonth,
    blocksForSelectedDate,
    allWorkBlocks,
    tasks,
    universityCourses,
    universityEvaluations,
    habits,
    allEnrichedHabits,
    badgesSummary,
    notes,
    telemetry,
    handleQuickHabitTap,
    toggleBinaryHabitForDate,
    toggleTask,
  } = useDashboardData(activeUserId);

  const {
    reports: monthlyReports,
    selectedReport: selectedMonthlyReport,
    selectedDetails: selectedMonthlyDetails,
    selectedMonthKey: selectedMonthlyReportKey,
    isSelectedReportLive,
    payrollConfig,
    canGoPrev: canGoPrevMonthlyReport,
    canGoNext: canGoNextMonthlyReport,
    nextReportInfo: nextMonthlyReportInfo,
    goToPrevReport: goToPrevMonthlyReport,
    goToNextReport: goToNextMonthlyReport,
    selectReportMonth: selectMonthlyReportMonth,
    savePayrollSettings,
    updateMonthCutoffOverride,
  } = useMonthlyReports(activeUserId);

  const {
    extendShiftOnDate,
    swapShiftOnDate,
    addExtraOrDoubleShift,
    revertShiftAdjustment,
  } = useCalendarSchedule(todayKey, activeUserId);

  const [searchQuery, setSearchQuery] = useState('');
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>('all');
  const [dayPickerHabitId, setDayPickerHabitId] = useState<string | null>(null);
  const [monthlyReportDetailOpen, setMonthlyReportDetailOpen] = useState(false);
  const [payrollSettingsOpen, setPayrollSettingsOpen] = useState(false);
  const [dashboardShiftAdjustDateKey, setDashboardShiftAdjustDateKey] =
    useState<string | null>(null);
  const dayPickerHabit = useMemo(
    () => allEnrichedHabits.find((h) => h.id === dayPickerHabitId) ?? null,
    [allEnrichedHabits, dayPickerHabitId]
  );
  const [syncState, setSyncState] = useState<SyncStatusSnapshot>({
    status: 'idle',
    lastSyncedAt: 0,
    dirtyCount: 0,
    lastError: null,
    isHydrated: false,
  });

  useEffect(() => {
    return subscribeSyncStatus(setSyncState);
  }, []);

  const firstName = useMemo(() => {
    const rawName = session?.user?.name?.trim();
    if (rawName) return rawName.split(' ')[0] || rawName;
    const emailPrefix = session?.user?.email?.split('@')[0]?.trim();
    return emailPrefix || 'Usuario';
  }, [session?.user?.name, session?.user?.email]);

  const userInitials = useMemo(
    () => getUserInitials(session?.user?.name, session?.user?.email),
    [session?.user?.name, session?.user?.email]
  );

  const pendingTasks = useMemo(
    () => tasks.filter((t) => !t.isCompleted),
    [tasks]
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;

    return {
      blocks: blocksForSelectedDate
        .filter((b) => b.title.toLowerCase().includes(q))
        .slice(0, 3),
      tasks: tasks
        .filter(
          (t) =>
            t.title.toLowerCase().includes(q) ||
            (t.notes ?? '').toLowerCase().includes(q)
        )
        .slice(0, 4),
      habits: habits
        .filter((h) => h.title.toLowerCase().includes(q))
        .slice(0, 3),
      notes: notes
        .filter((n) => {
          if (normalizeEditableNoteTitle(n.title).toLowerCase().includes(q)) {
            return true;
          }
          if (isNotePinLocked(n)) {
            return false;
          }
          return getNotePreviewText(n).toLowerCase().includes(q);
        })
        .slice(0, 3),
    };
  }, [searchQuery, blocksForSelectedDate, tasks, habits, notes]);

  const totalSearchHits = searchResults
    ? searchResults.blocks.length +
    searchResults.tasks.length +
    searchResults.habits.length +
    searchResults.notes.length
    : 0;

  const moduleCards: Array<{
    key: MacModuleType;
    title: string;
    subtitle: string;
    stat: string;
    icon: typeof Calendar;
    route: '/(tabs)/calendar' | '/(tabs)/reminders' | '/(tabs)/habits' | '/(tabs)/notes';
  }> = [
      {
        key: 'calendar',
        title: 'Calendario',
        subtitle: 'Que tienes para hoy?',
        stat: `${blocksForSelectedDate.length} bloques`,
        icon: Calendar,
        route: '/(tabs)/calendar',
      },
      {
        key: 'reminders',
        title: 'Recordatorios',
        subtitle: 'No lo olvides!!',
        stat: `${telemetry.pendingTasks} pend.`,
        icon: Bell,
        route: '/(tabs)/reminders',
      },
      {
        key: 'habits',
        title: 'Hábitos',
        subtitle: 'Tracker de hábitos',
        stat: `${telemetry.completedHabits}/${telemetry.totalHabits} hoy`,
        icon: CheckSquare,
        route: '/(tabs)/habits',
      },
      {
        key: 'notes',
        title: 'Notas',
        subtitle: 'Documentos e Ideas',
        stat: `${notes.length} páginas`,
        icon: FileText,
        route: '/(tabs)/notes',
      },
    ];

  const isAuthenticated = Boolean(session?.user);

  return (
    <PlatformSafeAreaView
      style={[
        styles.safeArea,
        { backgroundColor: theme.canvas },
        webScreenSafeAreaStyle,
      ]}
      edges={WEB_TAB_SAFE_EDGES}
    >
      <ScrollView
        style={webVerticalScrollStyle}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: isDesktop ? 44 : 118 },
          !isDesktop && webMobileDockScrollPaddingStyle,
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* 1. HEADER SUPERIOR */}
        <View style={styles.headerRow}>
          <View style={styles.greetingRow}>
            {!hasDesktopRail ? <AppLogo size={42} /> : null}
            <View style={styles.greetingCol}>
              <Text style={[styles.greetingTitle, { color: theme.textPrimary }]}>
                Hola, {firstName}
              </Text>
              <Text style={[styles.greetingSub, { color: theme.textSecondary }]}>
                {formatHeaderDate()} · Listo para tus retos de hoy
              </Text>
            </View>
          </View>

          <View
            style={[
              styles.headerControls,
              !hasDesktopRail && styles.headerControlsMobile,
            ]}
          >
            {/* Buscador global pill */}
            <View
              style={[
                styles.searchPill,
                {
                  backgroundColor: theme.card,
                  borderColor: theme.glassBorder,
                  minWidth: isTabletOrWide ? 220 : 132,
                },
                !hasDesktopRail && styles.searchPillMobile,
              ]}
            >
              <Search size={15} color={theme.textMuted} strokeWidth={2} />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Buscar en tu workspace..."
                placeholderTextColor={theme.textMuted}
                style={[styles.searchInput, { color: theme.textPrimary }]}
              />
              {searchQuery.length > 0 ? (
                <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
                  <X size={14} color={theme.textMuted} strokeWidth={2} />
                </Pressable>
              ) : null}
            </View>

            {/* Sync status pill */}
            <Pressable
              onPress={() => void syncWithCloudflareD1({ forceFullPull: true })}
              style={[
                styles.syncPill,
                {
                  backgroundColor: theme.card,
                  borderColor: theme.glassBorder,
                },
              ]}
            >
              <RefreshCw
                size={13}
                color={
                  syncState.status === 'error'
                    ? theme.danger
                    : syncState.status === 'synced'
                      ? theme.success
                      : theme.textSecondary
                }
                strokeWidth={2}
              />
              <Text
                style={[
                  styles.syncPillText,
                  {
                    color:
                      syncState.status === 'error'
                        ? theme.danger
                        : theme.textPrimary,
                  },
                ]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {syncState.status === 'syncing'
                  ? 'Sincronizando...'
                  : syncState.status === 'error'
                    ? 'Error sync · Reintentar'
                    : syncState.dirtyCount > 0
                      ? 'Guardando...'
                      : 'Nube sincronizada'}
              </Text>
            </Pressable>

            {/* En móvil, Cuenta y Tema viven en el orbe Liquid Glass global junto al dock; en Web escritorio, Cuenta vive en WebTopNavbar */}
            {hasDesktopRail ? (
              <>
                {!hasWebTopNav ? (
                  /* Píldora de Cuenta / Perfil (solo tablet nativa con rail lateral) */
                  <LiquidGlassBubble
                    variant="pill"
                    borderRadius={radii.pill}
                    onPress={openAccountSheet}
                    accessibilityLabel="Abrir cuenta y perfil"
                    surfaceStyle={[
                      styles.accountPillSurface,
                      {
                        backgroundColor: theme.card,
                        borderColor: isAuthenticated
                          ? theme.glassBorderStrong
                          : theme.glassBorder,
                      },
                    ]}
                    contentStyle={styles.accountPill}
                  >
                    {isAuthenticated ? (
                      <View
                        style={[
                          styles.miniAvatar,
                          { backgroundColor: theme.accentPrimary },
                        ]}
                      >
                        <Text
                          style={[
                            styles.miniAvatarText,
                            { color: theme.accentPrimaryText },
                          ]}
                        >
                          {userInitials}
                        </Text>
                      </View>
                    ) : (
                      <User size={14} color={theme.textSecondary} strokeWidth={2} />
                    )}
                    <Text
                      style={[styles.accountPillText, { color: theme.textPrimary }]}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                    >
                      {isAuthenticated ? firstName : 'Iniciar sesión'}
                    </Text>
                  </LiquidGlassBubble>
                ) : null}

                {/* Botón CTA + Nuevo */}
                <LiquidGlassBubble
                  variant="cta"
                  borderRadius={radii.pill}
                  onPress={() => openQuickCapture('task')}
                  accessibilityLabel="Crear nuevo elemento"
                  surfaceStyle={{ backgroundColor: theme.accentVolt }}
                  contentStyle={styles.newCtaBtn}
                >
                  <Plus size={16} color={theme.accentVoltText} strokeWidth={2.3} />
                  <Text
                    style={[styles.newCtaText, { color: theme.accentVoltText }]}
                    numberOfLines={1}
                    ellipsizeMode="tail"
                  >
                    Nuevo
                  </Text>
                </LiquidGlassBubble>
              </>
            ) : null}
          </View>
        </View>

        {/* Resultados de búsqueda rápida */}
        {searchResults ? (
          <LiquidGlassCard style={styles.searchResultsCard} contentStyle={styles.searchResultsContent}>
            <View style={styles.searchResultsHeader}>
              <Text
                style={[styles.searchResultsTitle, { color: theme.textPrimary }]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                Resultados para “{searchQuery.trim()}” ({totalSearchHits})
              </Text>
              <Pressable onPress={() => setSearchQuery('')}>
                <Text style={[styles.clearSearchText, { color: theme.accentPrimaryLink }]}>
                  Cerrar
                </Text>
              </Pressable>
            </View>

            {totalSearchHits === 0 ? (
              <Text style={[styles.emptySearchText, { color: theme.textSecondary }]}>
                Sin coincidencias en bloques, recordatorios, hábitos o notas.
              </Text>
            ) : (
              <View style={styles.searchHitsList}>
                {searchResults.tasks.map((t) => (
                  <Pressable
                    key={t.id}
                    onPress={() => toggleTask(t.id)}
                    style={[styles.searchHitRow, { borderColor: theme.divider }]}
                  >
                    <Bell size={14} color={theme.textSecondary} strokeWidth={2} />
                    <Text style={[styles.searchHitText, { color: theme.textPrimary }]} numberOfLines={1}>
                      {t.title}
                    </Text>
                    <Text style={[styles.searchHitTag, { color: theme.textMuted }]}>
                      {t.isCompleted ? 'Hecho' : 'Pendiente'}
                    </Text>
                  </Pressable>
                ))}
                {searchResults.habits.map((h) => (
                  <Pressable
                    key={h.id}
                    onPress={() => handleQuickHabitTap(h.id)}
                    style={[styles.searchHitRow, { borderColor: theme.divider }]}
                  >
                    <Flame size={14} color={theme.textSecondary} strokeWidth={2} />
                    <Text style={[styles.searchHitText, { color: theme.textPrimary }]} numberOfLines={1}>
                      {h.title}
                    </Text>
                    <Text style={[styles.searchHitTag, { color: theme.textSecondary }]}>
                      {h.computedStreak}d racha
                    </Text>
                  </Pressable>
                ))}
                {searchResults.blocks.map((b) => (
                  <Pressable
                    key={b.id}
                    onPress={() => router.push('/(tabs)/calendar')}
                    style={[styles.searchHitRow, { borderColor: theme.divider }]}
                  >
                    <Calendar size={14} color={theme.textSecondary} strokeWidth={2} />
                    <Text style={[styles.searchHitText, { color: theme.textPrimary }]} numberOfLines={1}>
                      {b.title}
                    </Text>
                    <Text style={[styles.searchHitTag, { color: theme.textMuted }]}>
                      {b.startTime}–{b.endTime}
                    </Text>
                  </Pressable>
                ))}
                {searchResults.notes.map((n) => {
                  const locked = isNotePinLocked(n);
                  return (
                    <Pressable
                      key={n.id}
                      onPress={() =>
                        router.push({
                          pathname: '/(tabs)/notes',
                          params: { pageId: n.id },
                        })
                      }
                      style={[styles.searchHitRow, { borderColor: theme.divider }]}
                    >
                      {locked ? (
                        <Lock size={14} color={theme.accentPrimaryLink} />
                      ) : (
                        <FileText size={14} color={theme.textSecondary} strokeWidth={2} />
                      )}
                      <Text style={[styles.searchHitText, { color: theme.textPrimary }]} numberOfLines={1}>
                        {getNoteDisplayTitle(n)}
                      </Text>
                      <Text style={[styles.searchHitTag, { color: theme.textMuted }]}>
                        {locked ? 'PIN' : 'Nota'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </LiquidGlassCard>
        ) : null}

        {/* 2. FILA BENTO 1: RESUMEN DEL DÍA + MINI CALENDARIO */}
        <View
          style={[
            styles.bentoRow,
            { flexDirection: isDesktop ? 'row' : 'column' },
          ]}
        >
          {/* Tarjeta Hero Resumen del Día (50% en escritorio) */}
          <LiquidGlassCard
            style={[styles.heroCard, isDesktop && { flex: 1 }]}
            contentStyle={styles.heroCardContent}
          >
            <View style={styles.cardHeaderRow}>
              <View style={styles.cardTitleCol}>
                <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                  Resumen del Día
                </Text>
                <Text style={[styles.cardSubtitle, { color: theme.textSecondary }]}>
                  {selectedDateKey === todayKey
                    ? 'Cockpit de rendimiento en tiempo real'
                    : `Vista filtrada · ${selectedDateKey}`}
                </Text>
              </View>
              <View
                style={[
                  styles.statusLivePill,
                  {
                    backgroundColor: theme.pillBg,
                    borderColor: theme.glassBorder,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.statusLiveText,
                    { color: theme.textPrimary },
                  ]}
                >
                  Hoy
                </Text>
              </View>
            </View>

            {/* 3 métricas clave tabulares */}
            <View
              style={[
                styles.kpiRow,
                { flexDirection: isTabletOrWide ? 'row' : 'column' },
              ]}
            >
              <View
                style={[
                  styles.kpiCell,
                  {
                    backgroundColor: theme.cardElevated,
                    borderColor: theme.glassBorder,
                  },
                ]}
              >
                <View
                  style={[
                    styles.kpiAccentBar,
                    { backgroundColor: theme.accentPrimary },
                  ]}
                />
                <Text style={[styles.kpiLabel, { color: theme.textSecondary }]}>
                  Agenda
                </Text>
                <Text style={[styles.kpiValue, { color: theme.textPrimary }]}>
                  {telemetry.scheduledHours}
                </Text>
                <Text style={[styles.kpiMeta, { color: theme.textMuted }]}>
                  {blocksForSelectedDate.length} bloques hoy
                </Text>
              </View>

              <View
                style={[
                  styles.kpiCell,
                  {
                    backgroundColor: theme.cardElevated,
                    borderColor: theme.glassBorder,
                  },
                ]}
              >
                <View
                  style={[
                    styles.kpiAccentBar,
                    { backgroundColor: theme.accentPrimaryBorder },
                  ]}
                />
                <Text style={[styles.kpiLabel, { color: theme.textSecondary }]}>
                  Recordatorios
                </Text>
                <Text style={[styles.kpiValue, { color: theme.textPrimary }]}>
                  {telemetry.pendingTasks} pend.
                </Text>
                <Text style={[styles.kpiMeta, { color: theme.textMuted }]}>
                  {telemetry.pendingRemindersWithAlert} con aviso
                </Text>
              </View>

              <View
                style={[
                  styles.kpiCell,
                  {
                    backgroundColor: theme.cardElevated,
                    borderColor: theme.glassBorder,
                  },
                ]}
              >
                <View
                  style={[
                    styles.kpiAccentBar,
                    { backgroundColor: theme.textPrimary },
                  ]}
                />
                <Text style={[styles.kpiLabel, { color: theme.textSecondary }]}>
                  Hábitos
                </Text>
                <Text style={[styles.kpiValue, { color: theme.textPrimary }]}>
                  {telemetry.completedHabits}/{telemetry.totalHabits}
                </Text>
                <Text style={[styles.kpiMeta, { color: theme.textSecondary }]}>
                  {telemetry.unlockedBadges}/{telemetry.totalBadges} insignias
                </Text>
              </View>
            </View>

            <View style={[styles.dividerLine, { backgroundColor: theme.divider }]} />

            {/* Grilla de los 4 Módulos */}
            <View style={styles.modulesGrid}>
              {moduleCards.map((mod) => (
                <LiquidGlassBubble
                  key={mod.key}
                  variant="card"
                  borderRadius={radii.md}
                  enableSpotlight
                  onPress={() => router.push(mod.route)}
                  accessibilityLabel={`${mod.title}: ${mod.stat}`}
                  style={{ width: isTabletOrWide ? '48.8%' : '100%' }}
                  surfaceStyle={[
                    styles.moduleTileSurface,
                    {
                      backgroundColor: theme.cardElevated,
                      borderColor: theme.glassBorder,
                    },
                  ]}
                  contentStyle={styles.moduleTile}
                >
                  {({ hovered }) => (
                    <ModuleTileInner mod={mod} hovered={hovered} />
                  )}
                </LiquidGlassBubble>
              ))}
            </View>
          </LiquidGlassCard>

          {/* Calendario Mensual Amplio estilo macOS (mismo espacio 50% que Resumen) */}
          <View style={isDesktop ? { flex: 1 } : undefined}>
            <MiniCalendarBento
              calendarMonth={calendarMonth}
              selectedDateKey={selectedDateKey}
              todayKey={todayKey}
              activeDaysInMonth={activeDaysInMonth}
              allWorkBlocks={allWorkBlocks}
              tasks={tasks}
              universityCourses={universityCourses}
              universityEvaluations={universityEvaluations}
              onSelectDate={setSelectedDateKey}
              onPrevMonth={goToPrevMonth}
              onNextMonth={goToNextMonth}
              onGoToday={goToToday}
              onOpenFullCalendar={() => router.push('/(tabs)/calendar')}
            />
          </View>
        </View>

        {/* 2b. REPORTE MENSUAL (HORAS EXTRAS CLP, FERIADOS Y CORTE MODIFICABLE) */}
        <MonthlyReportBento
          reports={monthlyReports}
          selectedReport={selectedMonthlyReport}
          selectedDetails={selectedMonthlyDetails}
          isSelectedReportLive={isSelectedReportLive}
          canGoPrev={canGoPrevMonthlyReport}
          canGoNext={canGoNextMonthlyReport}
          nextReportInfo={nextMonthlyReportInfo}
          onPrevMonth={goToPrevMonthlyReport}
          onNextMonth={goToNextMonthlyReport}
          onSelectMonth={selectMonthlyReportMonth}
          onOpenDetail={() => setMonthlyReportDetailOpen(true)}
          onOpenPayrollSettings={() => setPayrollSettingsOpen(true)}
          onOpenQuickExtra={() => setDashboardShiftAdjustDateKey(selectedDateKey)}
        />

        {/* 3. FILA BENTO 2: HÁBITOS + PREMIOS | ACTIVIDADES + NOTAS */}
        <View
          style={[
            styles.bentoRow,
            { flexDirection: isDesktop ? 'row' : 'column' },
          ]}
        >
          {/* Columna Izquierda: Hábitos de Hoy + Premio */}
          <View style={[styles.bentoColumn, isDesktop && { flex: 1 }]}>
            {/* Hábitos de Hoy */}
            <LiquidGlassCard style={styles.bentoCard} contentStyle={styles.bentoCardContent}>
              <View style={styles.cardHeaderRow}>
                <View style={styles.cardTitleWithBadge}>
                  <MacIconBadge
                    icon={Flame}
                    module="habits"
                    containerSize={34}
                    size={17}
                  />
                  <View style={styles.cardTitleCol}>
                    <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                      Hábitos de Hoy
                    </Text>
                    <Text style={[styles.cardSubtitle, { color: theme.textSecondary }]}>
                      Checklist sincronizado
                    </Text>
                  </View>
                </View>

                <Pressable
                  onPress={() => router.push('/(tabs)/habits')}
                  style={styles.inlineLink}
                >
                  <Text style={[styles.inlineLinkText, { color: theme.accentPrimaryLink }]}>
                    Ver todo
                  </Text>
                  <ArrowRight size={13} color={theme.accentPrimaryLink} strokeWidth={2} />
                </Pressable>
              </View>

              <View style={styles.habitsSplitRow}>
                <View style={styles.habitsChecklistCol}>
                  {habits.slice(0, 4).map((habit) => (
                    <DashboardHabitMiniRow
                      key={habit.id}
                      habit={habit}
                      onQuickTap={handleQuickHabitTap}
                      onOpenDayPicker={(id) => setDayPickerHabitId(id)}
                    />
                  ))}
                </View>

                <View style={styles.ringWrapper}>
                  <ProgressRing
                    percentage={telemetry.habitPercent}
                    size={90}
                    strokeWidth={8}
                    label="Hoy"
                    streakDays={telemetry.dailyPerfectStreak}
                    listenToDayPerfect
                  />
                </View>
              </View>
            </LiquidGlassCard>

            {/* Insignias de Cumplimiento */}
            <LiquidGlassCard style={styles.bentoCard} contentStyle={styles.bentoCardContent}>
              {(() => {
                const nextBadge = telemetry.nextBadge;
                const NextBadgeIcon = nextBadge
                  ? resolveBadgeIcon(nextBadge.icon)
                  : Trophy;
                const progressPct = nextBadge ? nextBadge.progressPercent : 100;
                const showcaseBadges = [
                  ...badgesSummary.badges.filter((b) => b.unlocked),
                  ...badgesSummary.badges.filter((b) => !b.unlocked),
                ].slice(0, 6);

                return (
                  <>
                    <View style={styles.cardHeaderRow}>
                      <View style={styles.cardTitleWithBadge}>
                        {nextBadge ? (
                          <AnimatedBadgeMedallion
                            badge={nextBadge}
                            size={34}
                            enableFloat={false}
                            showShimmer={false}
                          />
                        ) : (
                          <NextBadgeIcon
                            size={18}
                            color={theme.accentPrimaryLink}
                            strokeWidth={2}
                          />
                        )}
                        <View style={styles.cardTitleCol}>
                          <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                            {nextBadge ? 'Próxima Insignia' : 'Insignias'}
                          </Text>
                          {nextBadge ? (
                            <Text style={[styles.cardSubtitle, { color: theme.textSecondary }]}>
                              {nextBadge.title} · {nextBadge.conditionLabel}
                            </Text>
                          ) : null}
                        </View>
                      </View>
                      <Pressable
                        onPress={() => router.push('/(tabs)/habits')}
                        style={styles.inlineLink}
                      >
                        <Text style={[styles.inlineLinkText, { color: theme.accentPrimaryLink }]}>
                          Ver todas
                        </Text>
                        <ArrowRight size={13} color={theme.accentPrimaryLink} strokeWidth={2} />
                      </Pressable>
                    </View>

                    <Text style={[styles.rewardMetaTitle, { color: theme.textSecondary }]}>
                      {nextBadge
                        ? `“${nextBadge.motivationalPhrase}”`
                        : '¡Completaste las 24 insignias disponibles!'}
                    </Text>

                    <View style={[styles.linearTrack, { backgroundColor: theme.pillBg }]}>
                      <View
                        style={[
                          styles.linearFill,
                          {
                            width: `${Math.max(6, progressPct)}%`,
                            backgroundColor: theme.accentPrimary,
                          },
                        ]}
                      />
                    </View>

                    <View style={styles.rewardBoundsRow}>
                      <Text style={[styles.rewardBoundText, { color: theme.textMuted }]}>
                        {nextBadge ? nextBadge.subtitleLabel : '100% completado'}
                      </Text>
                      <Text style={[styles.rewardBoundText, { color: theme.textPrimary }]}>
                        {telemetry.unlockedBadges}/{telemetry.totalBadges} logradas
                      </Text>
                    </View>

                    {/* Mini medallones 3D Fluency */}
                    <View style={styles.miniBadgesRow}>
                      {showcaseBadges.map((b, idx) => (
                        <Pressable
                          key={b.id}
                          onPress={() => {
                            if (b.unlocked) {
                              replayBadgeCelebration(b);
                            } else {
                              router.push('/(tabs)/habits');
                            }
                          }}
                          accessibilityLabel={`${b.title}: ${b.motivationalPhrase}`}
                        >
                          <AnimatedBadgeMedallion
                            badge={b}
                            size={36}
                            index={idx}
                            enableFloat={false}
                            showShimmer={b.unlocked}
                          />
                        </Pressable>
                      ))}
                    </View>
                  </>
                );
              })()}
            </LiquidGlassCard>
          </View>

          {/* Columna Derecha: Actividad & Avisos + Notas Rápidas */}
          <View style={[styles.bentoColumn, isDesktop && { flex: 1.45 }]}>
            {/* Actividad & Avisos */}
            <LiquidGlassCard style={styles.bentoCard} contentStyle={styles.bentoCardContent}>
              <View style={styles.cardHeaderRow}>
                <View style={styles.cardTitleCol}>
                  <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                    Actividad & Avisos
                  </Text>
                  <Text style={[styles.cardSubtitle, { color: theme.textSecondary }]}>
                    Tienes {blocksForSelectedDate.length} bloques y {pendingTasks.length} pendientes
                  </Text>
                </View>

                <View style={styles.filterPillsGroup}>
                  {(
                    [
                      { key: 'all', label: 'Todo' },
                      { key: 'calendar', label: 'Calendario' },
                      { key: 'reminders', label: 'Recordatorios' },
                    ] as const
                  ).map((tab) => {
                    const active = activityFilter === tab.key;

                    return (
                      <Pressable
                        key={tab.key}
                        onPress={() => setActivityFilter(tab.key)}
                        style={[
                          styles.segmentPill,
                          {
                            backgroundColor: active
                              ? theme.accentPrimary
                              : theme.pillBg,
                            borderColor: active
                              ? theme.accentPrimary
                              : theme.glassBorder,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.segmentPillText,
                            {
                              color: active
                                ? theme.accentPrimaryText
                                : theme.textSecondary,
                            },
                            active && { fontWeight: '700' },
                          ]}
                        >
                          {tab.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {/* Grilla compacta de bloques + recordatorios + tarjeta punteada */}
              <View style={styles.activityCardsGrid}>
                {activityFilter !== 'reminders'
                  ? blocksForSelectedDate.slice(0, 3).map((block, index) => {
                    const isPrimary = index === 0;
                    return (
                      <Pressable
                        key={block.id}
                        onPress={() => router.push('/(tabs)/calendar')}
                        style={({ pressed }) => [
                          styles.activityTile,
                          {
                            backgroundColor: theme.cardElevated,
                            borderColor: isPrimary
                              ? theme.accentPrimaryBorder
                              : theme.glassBorder,
                            width: isTabletOrWide ? '48.6%' : '100%',
                          },
                          pressed && { opacity: 0.88 },
                        ]}
                      >
                        <View style={styles.activityTileTop}>
                          <View
                            style={[
                              styles.activityBadge,
                              {
                                backgroundColor: isPrimary
                                  ? theme.accentPrimarySoft
                                  : theme.pillBg,
                              },
                            ]}
                          >
                            <Clock
                              size={12}
                              color={
                                isPrimary
                                  ? theme.accentPrimaryLink
                                  : theme.textSecondary
                              }
                              strokeWidth={2}
                            />
                            <Text
                              style={[
                                styles.activityBadgeText,
                                {
                                  color: isPrimary
                                    ? theme.accentPrimaryLink
                                    : theme.textSecondary,
                                },
                              ]}
                            >
                              {block.startTime} – {block.endTime}
                            </Text>
                          </View>
                          <ArrowUpRight
                            size={15}
                            color={theme.textMuted}
                            strokeWidth={2}
                          />
                        </View>

                        <Text
                          style={[
                            styles.activityTileTitle,
                            { color: theme.textPrimary },
                          ]}
                          numberOfLines={2}
                        >
                          {block.title}
                        </Text>
                        <Text
                          style={[
                            styles.activityTileMeta,
                            { color: theme.textSecondary },
                          ]}
                          numberOfLines={1}
                        >
                          {block.blockType === 'deep_work'
                            ? 'Deep Work'
                            : block.blockType === 'work_shift'
                              ? 'Turno Laboral'
                              : 'Personal'}
                        </Text>
                      </Pressable>
                    );
                  })
                  : null}

                {activityFilter !== 'calendar'
                  ? pendingTasks.slice(0, 3).map((task) => {
                    const clock = formatAlertClock(task.reminderAt);
                    const sourceNote = task.sourcePageId
                      ? notes.find((p) => p.id === task.sourcePageId)
                      : undefined;
                    return (
                      <View
                        key={task.id}
                        style={[
                          styles.activityTile,
                          {
                            backgroundColor: theme.cardElevated,
                            borderColor: theme.glassBorder,
                            width: isTabletOrWide ? '48.6%' : '100%',
                          },
                        ]}
                      >
                        <View style={styles.activityTileTop}>
                          <Pressable
                            onPress={() => toggleTask(task.id)}
                            hitSlop={8}
                            style={styles.reminderToggleRow}
                          >
                            <Circle
                              size={18}
                              color={theme.textSecondary}
                              strokeWidth={2}
                            />
                            <Text
                              style={[
                                styles.priorityTag,
                                {
                                  color:
                                    task.priority === 3
                                      ? theme.textPrimary
                                      : theme.textSecondary,
                                },
                              ]}
                            >
                              {getPriorityLabel(task.priority)}
                            </Text>
                          </Pressable>

                          {clock ? (
                            <View
                              style={[
                                styles.alertMiniPill,
                                { backgroundColor: theme.pillBg },
                              ]}
                            >
                              <Bell
                                size={11}
                                color={theme.textSecondary}
                                strokeWidth={2}
                              />
                              <Text
                                style={[
                                  styles.alertMiniText,
                                  { color: theme.textPrimary },
                                ]}
                              >
                                {clock}
                              </Text>
                            </View>
                          ) : null}
                        </View>

                        <Pressable onPress={() => toggleTask(task.id)}>
                          <Text
                            style={[
                              styles.activityTileTitle,
                              { color: theme.textPrimary },
                            ]}
                            numberOfLines={2}
                          >
                            {task.title}
                          </Text>
                        </Pressable>

                        {sourceNote ? (
                          <Pressable
                            onPress={() =>
                              router.push({
                                pathname: '/(tabs)/notes',
                                params: { pageId: sourceNote.id },
                              })
                            }
                            style={styles.noteOriginLink}
                          >
                            <FileText size={11} color={theme.accentPrimaryLink} />
                            <Text
                              style={[
                                styles.activityTileMeta,
                                { color: theme.accentPrimaryLink },
                              ]}
                              numberOfLines={1}
                            >
                              Nota: {getNoteDisplayTitle(sourceNote)}
                            </Text>
                          </Pressable>
                        ) : (
                          <Text
                            style={[
                              styles.activityTileMeta,
                              { color: theme.textSecondary },
                            ]}
                            numberOfLines={1}
                          >
                            {task.notes || 'Recordatorio activo'}
                          </Text>
                        )}
                      </View>
                    );
                  })
                  : null}

                {/* Tarjeta punteada + Añadir */}
                <Pressable
                  onPress={() =>
                    openQuickCapture(
                      activityFilter === 'calendar' ? 'schedule' : 'task'
                    )
                  }
                  style={({ pressed }) => [
                    styles.addDashedTile,
                    {
                      borderColor: theme.glassBorderStrong,
                      backgroundColor: theme.cardMuted,
                      width: isTabletOrWide ? '48.6%' : '100%',
                    },
                    pressed && { opacity: 0.78 },
                  ]}
                >
                  <Plus
                    size={22}
                    color={theme.textSecondary}
                    strokeWidth={iconMetrics.strokeWidth}
                  />
                  <Text
                    style={[styles.addDashedText, { color: theme.textSecondary }]}
                  >
                    {activityFilter === 'calendar'
                      ? 'Añadir Bloque'
                      : 'Añadir Actividad'}
                  </Text>
                </Pressable>
              </View>
            </LiquidGlassCard>

            {/* Notas Rápidas (Estilo Notion) */}
            <LiquidGlassCard style={styles.bentoCard} contentStyle={styles.bentoCardContent}>
              <View style={styles.cardHeaderRow}>
                <View style={styles.cardTitleWithBadge}>
                  <MacIconBadge
                    icon={FileText}
                    module="notes"
                    containerSize={34}
                    size={17}
                  />
                  <View style={styles.cardTitleCol}>
                    <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                      Notas Rápidas
                    </Text>
                    <Text style={[styles.cardSubtitle, { color: theme.textSecondary }]}>
                      Workspace estilo Notion
                    </Text>
                  </View>
                </View>

                <View style={styles.notesActionsRight}>
                  <Pressable
                    onPress={() => openQuickCapture('note')}
                    style={[
                      styles.smallNewNoteBtn,
                      {
                        backgroundColor: theme.pillBg,
                        borderColor: theme.glassBorder,
                      },
                    ]}
                  >
                    <Plus size={13} color={theme.textPrimary} strokeWidth={2.3} />
                    <Text
                      style={[
                        styles.smallNewNoteText,
                        { color: theme.textPrimary },
                      ]}
                    >
                      Nueva Nota
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => router.push('/(tabs)/notes')}
                    style={styles.inlineLink}
                  >
                    <Text style={[styles.inlineLinkText, { color: theme.accentPrimaryLink }]}>
                      Abrir
                    </Text>
                    <ArrowRight size={13} color={theme.accentPrimaryLink} strokeWidth={2} />
                  </Pressable>
                </View>
              </View>

              <View style={styles.notesList}>
                {notes.slice(0, 3).map((page) => {
                  const locked = isNotePinLocked(page);
                  const preview = locked
                    ? 'Contenido protegido con PIN'
                    : getNotePreviewText(page);
                  const hasTitle = hasCustomNoteTitle(page);
                  const tagLabel = locked ? 'PIN' : parseFirstTag(page.tags);
                  const NoteIcon = resolveNoteIcon(page.icon);
                  return (
                    <Pressable
                      key={page.id}
                      onPress={() =>
                        router.push({
                          pathname: '/(tabs)/notes',
                          params: { pageId: page.id },
                        })
                      }
                      style={({ pressed }) => [
                        styles.noteRowCard,
                        {
                          backgroundColor: theme.cardElevated,
                          borderColor: theme.glassBorder,
                        },
                        pressed && { opacity: 0.84 },
                      ]}
                    >
                      <View
                        style={[
                          styles.noteRowIconBox,
                          { backgroundColor: theme.pillBg },
                        ]}
                      >
                        <NoteIcon size={15} color={theme.accentPrimaryLink} />
                      </View>
                      <View style={styles.noteRowMain}>
                        <View style={styles.noteTitleRow}>
                          {page.isPinned ? (
                            <Pin
                              size={12}
                              color={theme.accentPrimaryLink}
                              strokeWidth={2.2}
                            />
                          ) : null}
                          {locked ? (
                            <Lock size={12} color={theme.accentPrimaryLink} />
                          ) : null}
                          <Text
                            style={[
                              styles.noteTitle,
                              {
                                color: hasTitle
                                  ? theme.textPrimary
                                  : theme.textMuted,
                              },
                            ]}
                            numberOfLines={1}
                          >
                            {getNoteDisplayTitle(page)}
                          </Text>
                        </View>
                        <Text
                          style={[styles.noteExcerpt, { color: theme.textSecondary }]}
                          numberOfLines={1}
                        >
                          {preview || 'Página vacía lista para escribir...'}
                        </Text>
                      </View>

                      <View
                        style={[
                          styles.noteTagPill,
                          {
                            backgroundColor: locked
                              ? theme.accentPrimarySoft
                              : theme.pillBg,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.noteTagText,
                            {
                              color: locked
                                ? theme.accentPrimaryLink
                                : theme.textSecondary,
                            },
                          ]}
                          numberOfLines={1}
                          ellipsizeMode="tail"
                        >
                          {tagLabel}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>

              {/* Plantillas de 1 toque directamente desde Dashboard */}
              <View style={styles.quickTemplatesRow}>
                {(
                  [
                    { id: 'journaling_3min' as NoteTemplateId, label: 'Journaling 3m' },
                    { id: 'weekly_review' as NoteTemplateId, label: 'Revisión Sem.' },
                    { id: 'meeting_notes' as NoteTemplateId, label: 'Reunión' },
                  ] as const
                ).map((tpl) => (
                  <Pressable
                    key={tpl.id}
                    onPress={() => {
                      const data = instantiateNoteTemplate(tpl.id);
                      const created = insertNotePageOfflineFirst({
                        title: data.title,
                        icon: data.icon,
                        tags: data.tags,
                        blocksJson: JSON.stringify(data.blocks),
                        contentMarkdown: data.contentMarkdown,
                        userId: activeUserId,
                      });
                      router.push({
                        pathname: '/(tabs)/notes',
                        params: { pageId: created.id },
                      });
                    }}
                    style={({ pressed }) => [
                      styles.quickTemplateChip,
                      {
                        backgroundColor: theme.pillBg,
                        borderColor: theme.glassBorder,
                        opacity: pressed ? 0.8 : 1,
                      },
                    ]}
                  >
                    <Plus size={11} color={theme.accentPrimaryLink} strokeWidth={2.2} />
                    <Text
                      style={[
                        styles.quickTemplateText,
                        { color: theme.textSecondary },
                      ]}
                    >
                      {tpl.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </LiquidGlassCard>
          </View>
        </View>
      </ScrollView>

      <BinaryHabitDayPickerModal
        visible={Boolean(dayPickerHabit)}
        habit={dayPickerHabit}
        todayKey={todayKey}
        onClose={() => setDayPickerHabitId(null)}
        onToggleDate={toggleBinaryHabitForDate}
      />

      <MonthlyReportDetailModal
        visible={monthlyReportDetailOpen}
        reports={monthlyReports}
        selectedReport={selectedMonthlyReport}
        selectedDetails={selectedMonthlyDetails}
        isSelectedReportLive={isSelectedReportLive}
        canGoPrev={canGoPrevMonthlyReport}
        canGoNext={canGoNextMonthlyReport}
        onPrevMonth={goToPrevMonthlyReport}
        onNextMonth={goToNextMonthlyReport}
        onSelectMonth={selectMonthlyReportMonth}
        onOpenPayrollSettings={() => {
          setMonthlyReportDetailOpen(false);
          setPayrollSettingsOpen(true);
        }}
        onOpenShiftAdjustment={(dk) => setDashboardShiftAdjustDateKey(dk)}
        onClose={() => setMonthlyReportDetailOpen(false)}
      />

      <PayrollSettingsModal
        visible={payrollSettingsOpen}
        config={payrollConfig}
        selectedMonthKey={selectedMonthlyReportKey}
        onSaveSettings={savePayrollSettings}
        onUpdateMonthCutoff={updateMonthCutoffOverride}
        onClose={() => setPayrollSettingsOpen(false)}
      />

      <ShiftAdjustmentModal
        visible={Boolean(dashboardShiftAdjustDateKey)}
        initialDateKey={dashboardShiftAdjustDateKey ?? selectedDateKey}
        todayKey={todayKey}
        allWorkBlocks={allWorkBlocks}
        overtimeHourlyRate={payrollConfig.effectiveOvertimeHourlyRate}
        onExtendShift={extendShiftOnDate}
        onSwapShift={swapShiftOnDate}
        onAddExtraOrDoubleShift={addExtraOrDoubleShift}
        onRevertShift={revertShiftAdjustment}
        onClose={() => setDashboardShiftAdjustDateKey(null)}
      />
    </PlatformSafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    overflow: 'hidden',
  },
  scrollContent: {
    width: '100%',
    maxWidth: 1260,
    alignSelf: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.lg,
  },
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    flexShrink: 1,
    minWidth: 0,
  },
  greetingCol: {
    gap: 2,
    flexShrink: 1,
    minWidth: 0,
  },
  greetingTitle: {
    fontSize: 26,
    ...typography.screenTitle,
  },
  greetingSub: {
    fontSize: 13,
    ...typography.bodyMedium,
  },
  headerControls: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headerControlsMobile: {
    width: '100%',
    flexWrap: 'nowrap',
  },
  searchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: 13,
    height: 38,
  },
  searchPillMobile: {
    flex: 1,
    minWidth: 0,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    fontSize: Platform.OS === 'web' ? 16 : 13,
    ...typography.bodyMedium,
  },
  syncPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: 12,
    height: 38,
    minWidth: 0,
    maxWidth: '100%',
    flexShrink: 1,
    overflow: 'hidden',
  },
  syncPillText: {
    fontSize: 12,
    flexShrink: 1,
    minWidth: 0,
    ...typography.bodySemiBold,
  },
  accountPillSurface: {
    borderWidth: 1,
    borderRadius: radii.pill,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  accountPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 11,
    height: 38,
    minWidth: 0,
    maxWidth: '100%',
  },
  miniAvatar: {
    width: 22,
    height: 22,
    flexShrink: 0,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniAvatarText: {
    fontSize: 10,
    fontWeight: '800',
  },
  accountPillText: {
    fontSize: 12,
    flexShrink: 1,
    minWidth: 0,
    ...typography.bodySemiBold,
  },
  newCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: radii.pill,
    paddingHorizontal: 15,
    height: 38,
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  newCtaText: {
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
    minWidth: 0,
  },
  searchResultsCard: {
    borderRadius: radii.lg,
  },
  searchResultsContent: {
    gap: spacing.sm,
  },
  searchResultsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  searchResultsTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    fontWeight: '700',
  },
  clearSearchText: {
    fontSize: 12,
    fontWeight: '600',
  },
  emptySearchText: {
    fontSize: 13,
  },
  searchHitsList: {
    gap: 6,
  },
  searchHitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  searchHitText: {
    flex: 1,
    minWidth: 0,
    fontSize: 13,
    fontWeight: '600',
  },
  searchHitTag: {
    fontSize: 11,
    fontWeight: '600',
  },
  bentoRow: {
    gap: spacing.lg,
  },
  bentoColumn: {
    gap: spacing.lg,
  },
  heroCard: {
    borderRadius: 24,
  },
  heroCardContent: {
    gap: spacing.md,
  },
  bentoCard: {
    borderRadius: 24,
  },
  bentoCardContent: {
    gap: spacing.md,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  cardTitleWithBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
    minWidth: 0,
  },
  cardTitleCol: {
    flexShrink: 1,
    minWidth: 0,
  },
  cardTitle: {
    fontSize: 17,
    ...typography.cardTitle,
  },
  cardSubtitle: {
    fontSize: 12,
    marginTop: 1,
  },
  statusLivePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  statusLiveText: {
    fontSize: 11,
    fontWeight: '700',
  },
  kpiRow: {
    gap: spacing.sm,
  },
  kpiCell: {
    flex: 1,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
    gap: 4,
  },
  kpiAccentBar: {
    width: 24,
    height: 3,
    borderRadius: 2,
    marginBottom: 4,
  },
  kpiLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  kpiValue: {
    fontSize: 22,
    fontVariant: ['tabular-nums'],
    ...typography.kpiValue,
  },
  kpiMeta: {
    fontSize: 11,
    fontWeight: '500',
  },
  dividerLine: {
    height: 1,
    width: '100%',
  },
  modulesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  moduleTileSurface: {
    borderRadius: radii.md,
    borderWidth: 1,
  },
  moduleTile: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  moduleTileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  moduleTileText: {
    gap: 2,
    minWidth: 0,
  },
  moduleTileTitle: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  moduleTileBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    minWidth: 0,
  },
  moduleTileSub: {
    fontSize: 12,
    flexShrink: 1,
    minWidth: 0,
    ...typography.caption,
  },
  moduleTileStat: {
    fontSize: 12,
    fontWeight: '700',
    flexShrink: 0,
  },
  inlineLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  inlineLinkText: {
    fontSize: 12,
    fontWeight: '600',
  },
  habitsSplitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  habitsChecklistCol: {
    flex: 1,
    minWidth: 0,
    gap: spacing.xs,
  },
  habitMiniRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radii.squircle,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  habitCheckBox: {
    width: 18,
    height: 18,
    borderRadius: 6,
    borderWidth: 1.6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  habitMiniTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  habitMiniStreak: {
    fontSize: 11,
    fontWeight: '700',
  },
  ringWrapper: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: 2,
  },
  rewardPercentText: {
    fontSize: 12,
    fontWeight: '700',
  },
  rewardMetaTitle: {
    fontSize: 13,
    fontWeight: '500',
  },
  linearTrack: {
    height: 9,
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  linearFill: {
    height: '100%',
    borderRadius: radii.pill,
  },
  rewardBoundsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rewardBoundText: {
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  miniBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    paddingTop: 2,
  },
  miniMedallion: {
    width: 32,
    height: 32,
    borderRadius: 10,
    borderCurve: 'continuous',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterPillsGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
  },
  segmentPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  segmentPillText: {
    fontSize: 11,
    fontWeight: '600',
  },
  activityCardsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  activityTile: {
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
    minHeight: 114,
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  activityTileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  activityBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.pill,
    minWidth: 0,
    maxWidth: '100%',
    flexShrink: 1,
    overflow: 'hidden',
  },
  activityBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    flexShrink: 1,
    minWidth: 0,
    fontVariant: ['tabular-nums'],
  },
  activityTileTitle: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  activityTileMeta: {
    fontSize: 11,
    fontWeight: '500',
    flexShrink: 1,
    minWidth: 0,
  },
  noteOriginLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minWidth: 0,
    maxWidth: '100%',
  },
  noteRowIconBox: {
    width: 30,
    height: 30,
    flexShrink: 0,
    borderRadius: 9,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickTemplatesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  quickTemplateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  quickTemplateText: {
    fontSize: 11,
    fontWeight: '600',
  },
  reminderToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  priorityTag: {
    fontSize: 11,
    fontWeight: '700',
  },
  alertMiniPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  alertMiniText: {
    fontSize: 11,
    fontWeight: '700',
  },
  addDashedTile: {
    borderRadius: radii.md,
    borderWidth: 1.4,
    borderStyle: 'dashed',
    minHeight: 114,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: spacing.md,
  },
  addDashedText: {
    fontSize: 13,
    fontWeight: '600',
  },
  notesActionsRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  smallNewNoteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    borderWidth: 1,
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  smallNewNoteText: {
    fontSize: 11,
    fontWeight: '700',
    flexShrink: 1,
    minWidth: 0,
  },
  notesList: {
    gap: spacing.xs,
  },
  noteRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: radii.squircle,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
  },
  noteRowMain: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  noteTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minWidth: 0,
  },
  noteTitle: {
    fontSize: 14,
    fontWeight: '600',
    flexShrink: 1,
    minWidth: 0,
  },
  noteExcerpt: {
    fontSize: 12,
    ...typography.caption,
  },
  noteTagPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radii.pill,
    flexShrink: 0,
    maxWidth: 112,
    overflow: 'hidden',
  },
  noteTagText: {
    fontSize: 11,
    fontWeight: '600',
  },
});
