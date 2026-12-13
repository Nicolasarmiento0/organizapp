import type { Context, Hono, Next } from 'hono';
import { and, desc, eq, isNull, ne } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import {
  habits,
  habitLogs,
  notePages,
  tasks,
  universityCourses,
  universityEvaluations,
  widgetTokens,
  workBlocks,
  type HabitLogRecord,
  type UniversityCourseColor,
  type UniversityCourseRecord,
  type WorkBlockRecord,
} from '@organiza/shared/schema';
import {
  computeHabitStreakStats,
  getDayOfWeekFromDateKey,
  isHabitLogCompleted,
  isHabitPausedOnDate,
  isHabitScheduledOnDate,
  parseScheduledDays,
} from '@organiza/shared/habitStreak';
import { getChileHolidaysMapForRange } from '@organiza/shared/chileHolidays';
import {
  cleanShiftDisplayLabel,
  resolveEffectiveEndDateKey,
  resolveShiftInitial,
} from '@organiza/shared/shiftInitials';
import {
  generateSessionToken,
  hashToken,
  resolveAppUrl,
  type AuthenticatedUser,
  type CloudflareBindings,
} from './auth';
import {
  diffDateKeysInDays,
  getLocalDateAndTimeParts,
} from './universityNotifications';

export interface WidgetAppVariables {
  user: AuthenticatedUser;
}

export type WidgetApp = Hono<{
  Bindings: CloudflareBindings;
  Variables: WidgetAppVariables;
}>;

type AppContext = Context<{
  Bindings: CloudflareBindings;
  Variables: WidgetAppVariables;
}>;

interface RegisterWidgetRoutesDeps {
  requireAuth: (c: AppContext, next: Next) => Promise<Response | void>;
  getAuthenticatedUser: (c: AppContext) => Promise<AuthenticatedUser | null>;
  logEvent: (
    level: 'info' | 'warn' | 'error',
    event: string,
    details: Record<string, unknown>
  ) => void;
}

const DEFAULT_WIDGET_SCOPES = 'calendar:read,habits:write,notes:write';
const DEFAULT_TIMEZONE = 'America/Santiago';
const LAST_USED_TOUCH_INTERVAL_MS = 60_000;

const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

const MONTH_SHORT_ES = [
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

const UNIVERSITY_COLOR_SWATCH: Record<UniversityCourseColor, string> = {
  rose: '#E26D7A',
  amber: '#D99B26',
  sand: '#9B8269',
  peach: '#D97B48',
  blue: '#3B82F6',
  emerald: '#10B981',
  purple: '#8B5CF6',
};

const CALENDAR_HEX = {
  coral: '#FA6B6B',
  shiftPurple: '#7C3AED',
  habitEmerald: '#059669',
  meetingAmber: '#F59E0B',
  reminderSky: '#0EA5E9',
} as const;

function sanitizeTimeZone(raw?: string | null): string {
  const clean = (raw ?? '').trim();
  if (!clean) return DEFAULT_TIMEZONE;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: clean });
    return clean;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

function isValidDateKey(raw?: string | null): raw is string {
  if (!raw) return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
  if (!match) return false;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function formatUtcDateKey(year: number, monthIndex: number, day: number): string {
  const dt = new Date(Date.UTC(year, monthIndex, day));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function buildMonthGrid42Utc(
  year: number,
  monthIndex: number,
  todayKey: string
): Array<{
  dateKey: string;
  dayNumber: number;
  monthIndex: number;
  inCurrentMonth: boolean;
  isToday: boolean;
}> {
  const firstDay = new Date(Date.UTC(year, monthIndex, 1));
  const startOffset = (firstDay.getUTCDay() + 6) % 7; // Lunes = 0 .. Domingo = 6

  const cells: Array<{
    dateKey: string;
    dayNumber: number;
    monthIndex: number;
    inCurrentMonth: boolean;
    isToday: boolean;
  }> = [];

  for (let i = 0; i < 42; i += 1) {
    const dt = new Date(Date.UTC(year, monthIndex, 1 - startOffset + i));
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth();
    const day = dt.getUTCDate();
    const dateKey = `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    cells.push({
      dateKey,
      dayNumber: day,
      monthIndex: m,
      inCurrentMonth: m === monthIndex && y === year,
      isToday: dateKey === todayKey,
    });
  }

  return cells;
}

function resolveBlockColor(block: WorkBlockRecord): string {
  if (block.color) return block.color;
  if (block.blockType === 'work_shift') return CALENDAR_HEX.shiftPurple;
  if (block.blockType === 'meeting') return CALENDAR_HEX.meetingAmber;
  if (block.blockType === 'break') return CALENDAR_HEX.habitEmerald;
  return CALENDAR_HEX.coral;
}

function formatShortDateEs(dateKey: string): string {
  const [, mStr, dStr] = dateKey.split('-');
  const day = Number(dStr) || 1;
  const monthIdx = Math.max(0, Math.min(11, Number(mStr) - 1));
  return `${day} ${MONTH_SHORT_ES[monthIdx] ?? ''}`.trim();
}

interface WidgetNoteBlock {
  id: string;
  type: 'paragraph' | 'h1' | 'h2' | 'h3' | 'checklist' | 'callout' | 'divider';
  text: string;
  checked?: boolean;
  tone?: 'idea' | 'info' | 'warning' | 'focus';
}

function buildBlocksAndMarkdownForWidgetNote(
  rawBody: string,
  mode: 'note' | 'checklist'
): { blocks: WidgetNoteBlock[]; contentMarkdown: string } {
  const normalized = rawBody.replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return {
      blocks: [{ id: crypto.randomUUID(), type: 'paragraph', text: '' }],
      contentMarkdown: '',
    };
  }

  const lines = normalized.split('\n');
  const blocks: WidgetNoteBlock[] = [];
  const mdLines: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (mode === 'checklist') {
      const checkedMatch = /^[-*]?\s*\[([xX ])\]\s*(.*)$/.exec(trimmed);
      const checked = checkedMatch ? checkedMatch[1]?.toLowerCase() === 'x' : false;
      const text = checkedMatch
        ? (checkedMatch[2] ?? '').trim()
        : trimmed.replace(/^[-*•]\s*/, '');
      if (!text) continue;
      blocks.push({
        id: crypto.randomUUID(),
        type: 'checklist',
        text,
        checked,
      });
      mdLines.push(`- [${checked ? 'x' : ' '}] ${text}`);
      continue;
    }

    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      blocks.push({ id: crypto.randomUUID(), type: 'divider', text: '' });
      mdLines.push('---');
      continue;
    }
    if (trimmed.startsWith('### ')) {
      const text = trimmed.slice(4).trim();
      blocks.push({ id: crypto.randomUUID(), type: 'h3', text });
      mdLines.push(`### ${text}`);
      continue;
    }
    if (trimmed.startsWith('## ')) {
      const text = trimmed.slice(3).trim();
      blocks.push({ id: crypto.randomUUID(), type: 'h2', text });
      mdLines.push(`## ${text}`);
      continue;
    }
    if (trimmed.startsWith('# ')) {
      const text = trimmed.slice(2).trim();
      blocks.push({ id: crypto.randomUUID(), type: 'h1', text });
      mdLines.push(`# ${text}`);
      continue;
    }
    const checkMatch = /^[-*]\s*\[([xX ])\]\s*(.*)$/.exec(trimmed);
    if (checkMatch) {
      const checked = checkMatch[1]?.toLowerCase() === 'x';
      const text = (checkMatch[2] ?? '').trim();
      blocks.push({ id: crypto.randomUUID(), type: 'checklist', text, checked });
      mdLines.push(`- [${checked ? 'x' : ' '}] ${text}`);
      continue;
    }
    if (trimmed.startsWith('> ')) {
      const text = trimmed.slice(2).trim();
      blocks.push({
        id: crypto.randomUUID(),
        type: 'callout',
        text,
        tone: 'idea',
      });
      mdLines.push(`> ${text}`);
      continue;
    }

    blocks.push({ id: crypto.randomUUID(), type: 'paragraph', text: trimmed });
    mdLines.push(trimmed);
  }

  if (blocks.length === 0) {
    blocks.push({ id: crypto.randomUUID(), type: 'paragraph', text: '' });
  }

  return {
    blocks,
    contentMarkdown: mdLines.join('\n'),
  };
}

function normalizeWidgetTags(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return Array.from(
      new Set(
        raw
          .map((item) => String(item ?? '').trim().replace(/^#/, ''))
          .filter((tag) => tag.length > 0 && !tag.startsWith('__'))
      )
    ).slice(0, 8);
  }
  if (typeof raw === 'string' && raw.trim()) {
    return Array.from(
      new Set(
        raw
          .split(/[,;\n]+/)
          .map((item) => item.trim().replace(/^#/, ''))
          .filter((tag) => tag.length > 0 && !tag.startsWith('__'))
      )
    ).slice(0, 8);
  }
  return [];
}

function extractWidgetTokenHeader(c: AppContext): string | null {
  const custom = c.req.header('X-Widget-Token')?.trim();
  if (custom) return custom;
  const auth = c.req.header('Authorization')?.trim();
  if (auth?.startsWith('Bearer ')) {
    const token = auth.slice(7).trim();
    if (token) return token;
  }
  return null;
}

function scheduleBackgroundWork(c: AppContext, work: Promise<unknown>): void {
  try {
    c.executionCtx.waitUntil(work.catch(() => {}));
  } catch {
    void work.catch(() => {});
  }
}

function normalizeHabitMatchCandidate(raw: string): string {
  // Permite pasar directamente la etiqueta elegida en un menú de Atajos de iOS
  // (ej. "○ Leer 20 min · 🔥 8d" o "✓ Agua (3/8)")
  return raw
    .trim()
    .replace(/^[○✓✔✅•\-]+\s*/u, '')
    .split('·')[0]!
    .replace(/\s*\(\d+\/\d+\)\s*$/, '')
    .trim()
    .toLowerCase();
}

export function registerWidgetRoutes(
  app: WidgetApp,
  deps: RegisterWidgetRoutesDeps
): void {
  const { requireAuth, getAuthenticatedUser, logEvent } = deps;

  /**
   * Middleware para `/api/widgets/*`:
   * Acepta tokens de larga duración `orgw_*` (Header `Authorization: Bearer orgw_...`
   * o `X-Widget-Token`) y también una sesión Bearer activa de la PWA (para pruebas).
   */
  const requireWidgetAuth = async (c: AppContext, next: Next) => {
    const rawToken = extractWidgetTokenHeader(c);
    if (!rawToken) {
      return c.json({ ok: false, error: 'UNAUTHORIZED' }, 401);
    }

    const tokenHash = await hashToken(rawToken);
    const widgetRow = await c.env.DB.prepare(
      `SELECT wt.id AS token_id, wt.last_used_at, u.id, u.email, u.name
       FROM widget_tokens wt
       JOIN user u ON u.id = wt.user_id
       WHERE wt.token_hash = ? AND wt.revoked_at IS NULL
       LIMIT 1`
    )
      .bind(tokenHash)
      .first<{
        token_id: string;
        last_used_at: number | null;
        id: string;
        email: string;
        name: string;
      }>();

    if (widgetRow) {
      const now = Date.now();
      if (
        !widgetRow.last_used_at ||
        now - widgetRow.last_used_at >= LAST_USED_TOUCH_INTERVAL_MS
      ) {
        scheduleBackgroundWork(
          c,
          c.env.DB.prepare('UPDATE widget_tokens SET last_used_at = ? WHERE id = ?')
            .bind(now, widgetRow.token_id)
            .run()
        );
      }

      c.set('user', {
        id: widgetRow.id,
        email: widgetRow.email,
        name: widgetRow.name,
      });
      await next();
      return;
    }

    // Fallback: sesión Bearer estándar de la PWA
    const sessionUser = await getAuthenticatedUser(c);
    if (!sessionUser) {
      return c.json({ ok: false, error: 'UNAUTHORIZED' }, 401);
    }

    c.set('user', sessionUser);
    await next();
  };

  /**
   * ==========================================================================
   * 1. GESTIÓN DE TOKENS DE WIDGETS (Sesión de Usuario)
   * ==========================================================================
   */
  app.get('/api/widget-tokens', requireAuth, async (c) => {
    const user = c.get('user');
    const db = drizzle(c.env.DB);

    const rows = await db
      .select({
        id: widgetTokens.id,
        name: widgetTokens.name,
        tokenPrefix: widgetTokens.tokenPrefix,
        scopes: widgetTokens.scopes,
        lastUsedAt: widgetTokens.lastUsedAt,
        createdAt: widgetTokens.createdAt,
      })
      .from(widgetTokens)
      .where(and(eq(widgetTokens.userId, user.id), isNull(widgetTokens.revokedAt)))
      .orderBy(desc(widgetTokens.createdAt))
      .all();

    return c.json({
      ok: true,
      tokens: rows,
    });
  });

  app.post('/api/widget-tokens', requireAuth, async (c) => {
    const user = c.get('user');
    let body: { name?: string } = {};
    try {
      body = await c.req.json();
    } catch {
      body = {};
    }

    const name = (body.name ?? '').trim().slice(0, 60) || 'iPhone Widgets';
    const rawToken = `orgw_${generateSessionToken()}`;
    const tokenHash = await hashToken(rawToken);
    const tokenPrefix = rawToken.slice(0, 12);
    const id = crypto.randomUUID();
    const now = Date.now();

    const db = drizzle(c.env.DB);
    await db.insert(widgetTokens).values({
      id,
      userId: user.id,
      name,
      tokenHash,
      tokenPrefix,
      scopes: DEFAULT_WIDGET_SCOPES,
      lastUsedAt: null,
      revokedAt: null,
      createdAt: now,
    });

    logEvent('info', 'widget_token_created', {
      userId: user.id,
      tokenId: id,
      tokenPrefix,
    });

    return c.json(
      {
        ok: true,
        token: rawToken,
        record: {
          id,
          name,
          tokenPrefix,
          scopes: DEFAULT_WIDGET_SCOPES,
          lastUsedAt: null,
          createdAt: now,
        },
      },
      201
    );
  });

  app.delete('/api/widget-tokens/:id', requireAuth, async (c) => {
    const user = c.get('user');
    const tokenId = c.req.param('id')?.trim();
    if (!tokenId) {
      return c.json({ ok: false, error: 'INVALID_TOKEN_ID' }, 400);
    }

    const db = drizzle(c.env.DB);
    const existing = await db
      .select({ id: widgetTokens.id })
      .from(widgetTokens)
      .where(
        and(
          eq(widgetTokens.id, tokenId),
          eq(widgetTokens.userId, user.id),
          isNull(widgetTokens.revokedAt)
        )
      )
      .get();

    if (!existing) {
      return c.json({ ok: false, error: 'TOKEN_NOT_FOUND' }, 404);
    }

    const now = Date.now();
    await db
      .update(widgetTokens)
      .set({ revokedAt: now })
      .where(eq(widgetTokens.id, tokenId));

    logEvent('info', 'widget_token_revoked', {
      userId: user.id,
      tokenId,
    });

    return c.json({ ok: true, id: tokenId, revokedAt: now });
  });

  /**
   * ==========================================================================
   * 2. WIDGET 1 — VISTA MENSUAL CALENDARIO (`GET /api/widgets/calendar-month`)
   * ==========================================================================
   */
  app.get('/api/widgets/calendar-month', requireWidgetAuth, async (c) => {
    const user = c.get('user');
    const tz = sanitizeTimeZone(c.req.query('tz'));
    const nowMs = Date.now();
    const { dateKey: serverTodayKey } = getLocalDateAndTimeParts(nowMs, tz);
    const rawToday = c.req.query('today');
    const todayKey =
      isValidDateKey(rawToday) &&
      Math.abs(diffDateKeysInDays(rawToday.trim(), serverTodayKey)) <= 1
        ? rawToday.trim()
        : serverTodayKey;
    const [todayYStr, todayMStr] = todayKey.split('-');

    const requestedYear = Number(c.req.query('year'));
    const requestedMonth1Based = Number(c.req.query('month'));

    const year =
      Number.isInteger(requestedYear) && requestedYear >= 2000 && requestedYear <= 2100
        ? requestedYear
        : Number(todayYStr) || new Date().getUTCFullYear();
    const monthIndex =
      Number.isInteger(requestedMonth1Based) &&
      requestedMonth1Based >= 1 &&
      requestedMonth1Based <= 12
        ? requestedMonth1Based - 1
        : Math.max(0, Math.min(11, (Number(todayMStr) || 1) - 1));

    const cells = buildMonthGrid42Utc(year, monthIndex, todayKey);
    const firstGridKey = cells[0]!.dateKey;
    const lastGridKey = cells[cells.length - 1]!.dateKey;

    const db = drizzle(c.env.DB);
    const [userBlocks, userTasks, userCourses, userEvals] = await Promise.all([
      db
        .select()
        .from(workBlocks)
        .where(and(eq(workBlocks.userId, user.id), isNull(workBlocks.deletedAt)))
        .all(),
      db
        .select()
        .from(tasks)
        .where(
          and(
            eq(tasks.userId, user.id),
            isNull(tasks.deletedAt),
            eq(tasks.isCompleted, false)
          )
        )
        .all(),
      db
        .select()
        .from(universityCourses)
        .where(
          and(
            eq(universityCourses.userId, user.id),
            isNull(universityCourses.deletedAt),
            eq(universityCourses.isArchived, false)
          )
        )
        .all(),
      db
        .select()
        .from(universityEvaluations)
        .where(
          and(
            eq(universityEvaluations.userId, user.id),
            isNull(universityEvaluations.deletedAt),
            ne(universityEvaluations.status, 'completed')
          )
        )
        .all(),
    ]);

    const courseById = new Map<string, UniversityCourseRecord>();
    for (const course of userCourses) {
      courseById.set(course.id, course);
    }

    interface WidgetDayItem {
      id: string;
      title: string;
      kind: 'university' | 'reminder' | 'event';
      color: string;
      isDeadline?: boolean;
      courseName?: string;
      time?: string | null;
      isFlagged?: boolean;
      isMultiDay?: boolean;
      endDateKey?: string | null;
      priorityWeight: number;
    }

    interface WidgetShiftInfo {
      label: string;
      initial: string;
      color: string;
      kind: 'shift' | 'rest';
      startTime: string;
      endTime: string;
    }

    const shiftByDate = new Map<string, WidgetShiftInfo>();
    const itemsByDate = new Map<string, WidgetDayItem[]>();
    const linkedTaskKeys = new Set<string>();
    const holidaysByDate = getChileHolidaysMapForRange(firstGridKey, lastGridKey);

    const pushDayItem = (dateKey: string, item: WidgetDayItem) => {
      const list = itemsByDate.get(dateKey);
      if (list) list.push(item);
      else itemsByDate.set(dateKey, [item]);
    };

    const recurringBlocks: Array<{ block: WorkBlockRecord; days: Set<number> }> = [];
    for (const blk of userBlocks) {
      if (blk.isRecurring) {
        recurringBlocks.push({
          block: blk,
          days: new Set(parseScheduledDays(blk.recurrenceDays ?? '[1,2,3,4,5]')),
        });
      }
      const effectiveEnd = resolveEffectiveEndDateKey(blk.dateKey, blk.endDateKey);
      if (effectiveEnd < firstGridKey || blk.dateKey > lastGridKey) {
        continue;
      }

      const isMultiDay = effectiveEnd > blk.dateKey;
      const coveredKeys: string[] = isMultiDay
        ? cells
            .filter((cell) => cell.dateKey >= blk.dateKey && cell.dateKey <= effectiveEnd)
            .map((cell) => cell.dateKey)
        : [blk.dateKey];

      for (const targetKey of coveredKeys) {
        if (blk.linkedTaskId) {
          linkedTaskKeys.add(`${targetKey}:${blk.linkedTaskId}`);
        }

        if (blk.blockType === 'work_shift') {
          const cleanLabel = cleanShiftDisplayLabel(blk.title, 'shift');
          shiftByDate.set(targetKey, {
            label: cleanLabel,
            initial: resolveShiftInitial(blk.title, 'shift'),
            color: resolveBlockColor(blk),
            kind: 'shift',
            startTime: blk.startTime,
            endTime: blk.endTime,
          });
        } else if (blk.blockType === 'break') {
          if (!shiftByDate.has(targetKey)) {
            const cleanLabel = cleanShiftDisplayLabel(blk.title, 'rest');
            shiftByDate.set(targetKey, {
              label: cleanLabel,
              initial: resolveShiftInitial(blk.title, 'rest'),
              color: resolveBlockColor(blk),
              kind: 'rest',
              startTime: blk.startTime,
              endTime: blk.endTime,
            });
          }
        } else {
          pushDayItem(targetKey, {
            id: isMultiDay ? `blk-${blk.id}-${targetKey}` : `blk-${blk.id}`,
            title: blk.title,
            kind: 'event',
            color: resolveBlockColor(blk),
            time: blk.isAllDay || isMultiDay ? null : blk.startTime,
            isMultiDay,
            endDateKey: isMultiDay ? effectiveEnd : null,
            priorityWeight: isMultiDay ? 2 : 4,
          });
        }
      }
    }

    // Expandir bloques recurrentes sobre la grilla visible
    if (recurringBlocks.length > 0) {
      for (const cell of cells) {
        const dow = getDayOfWeekFromDateKey(cell.dateKey);
        for (const rec of recurringBlocks) {
          if (rec.block.dateKey >= cell.dateKey) continue;
          if (!rec.days.has(dow)) continue;
          if (rec.block.blockType === 'work_shift' || rec.block.blockType === 'break') {
            if (!shiftByDate.has(cell.dateKey)) {
              const kind = rec.block.blockType === 'break' ? 'rest' : 'shift';
              shiftByDate.set(cell.dateKey, {
                label: cleanShiftDisplayLabel(rec.block.title, kind),
                initial: resolveShiftInitial(rec.block.title, kind),
                color: resolveBlockColor(rec.block),
                kind,
                startTime: rec.block.startTime,
                endTime: rec.block.endTime,
              });
            }
          } else {
            pushDayItem(cell.dateKey, {
              id: `rec-${rec.block.id}-${cell.dateKey}`,
              title: rec.block.title,
              kind: 'event',
              color: resolveBlockColor(rec.block),
              time: rec.block.isAllDay ? null : rec.block.startTime,
              priorityWeight: 4,
            });
          }
        }
      }
    }

    // Evaluaciones de Universidad en todo su rango [startDate..effectiveEnd]
    let monthUniCount = 0;
    let monthDeadlineCount = 0;
    const monthStartKey = formatUtcDateKey(year, monthIndex, 1);
    const monthEndKey = formatUtcDateKey(year, monthIndex + 1, 0);

    for (const ev of userEvals) {
      const course = courseById.get(ev.courseId);
      if (!course) continue;
      const effectiveEnd = ev.endDate >= ev.startDate ? ev.endDate : ev.startDate;
      if (effectiveEnd >= monthStartKey && ev.startDate <= monthEndKey) {
        monthUniCount += 1;
        if (effectiveEnd >= monthStartKey && effectiveEnd <= monthEndKey) {
          monthDeadlineCount += 1;
        }
      }
      if (effectiveEnd < firstGridKey || ev.startDate > lastGridKey) {
        continue;
      }

      const swatch = UNIVERSITY_COLOR_SWATCH[course.color] ?? '#9B8269';
      for (const cell of cells) {
        if (cell.dateKey < ev.startDate || cell.dateKey > effectiveEnd) {
          continue;
        }
        const isDeadline = cell.dateKey === effectiveEnd;
        pushDayItem(cell.dateKey, {
          id: `uni-${ev.id}`,
          title: ev.title,
          kind: 'university',
          color: swatch,
          isDeadline,
          courseName: course.name,
          time: null,
          priorityWeight: isDeadline ? 0 : 2,
        });
      }
    }

    // Todos los recordatorios pendientes (con reminderAt o solo dueDate)
    for (const task of userTasks) {
      let effectiveKey: string | null = task.dueDate ?? null;
      let timeHHmm: string | null = null;
      if (typeof task.reminderAt === 'number' && Number.isFinite(task.reminderAt)) {
        const local = getLocalDateAndTimeParts(task.reminderAt, tz);
        effectiveKey = local.dateKey;
        timeHHmm = local.timeHHmm;
      }
      if (!effectiveKey) continue;
      if (effectiveKey < firstGridKey || effectiveKey > lastGridKey) continue;
      if (linkedTaskKeys.has(`${effectiveKey}:${task.id}`)) continue;

      const isUrgent = task.priority === 3 || Boolean(task.isFlagged);
      pushDayItem(effectiveKey, {
        id: `task-${task.id}`,
        title: task.title,
        kind: 'reminder',
        color: isUrgent ? CALENDAR_HEX.coral : CALENDAR_HEX.reminderSky,
        time: timeHHmm,
        isFlagged: Boolean(task.isFlagged),
        priorityWeight: isUrgent ? 1 : 3,
      });
    }

    let monthShifts = 0;
    let monthRestDays = 0;
    let monthEvents = 0;
    let monthReminders = 0;
    let monthHolidays = 0;

    const days = cells.map((cell) => {
      const shift = shiftByDate.get(cell.dateKey) ?? null;
      const holiday = holidaysByDate.get(cell.dateKey) ?? null;
      const rawItems = itemsByDate.get(cell.dateKey) ?? [];
      rawItems.sort((a, b) => {
        if (a.priorityWeight !== b.priorityWeight) {
          return a.priorityWeight - b.priorityWeight;
        }
        return (a.time ?? '99:99').localeCompare(b.time ?? '99:99');
      });

      let eventsCount = 0;
      let remindersCount = 0;
      let universityCount = 0;
      let hasDeadline = false;

      for (const item of rawItems) {
        if (item.kind === 'event') eventsCount += 1;
        else if (item.kind === 'reminder') remindersCount += 1;
        else if (item.kind === 'university') {
          universityCount += 1;
          if (item.isDeadline) hasDeadline = true;
        }
      }

      if (cell.inCurrentMonth) {
        if (shift?.kind === 'shift') monthShifts += 1;
        if (shift?.kind === 'rest') monthRestDays += 1;
        if (holiday) monthHolidays += 1;
        monthEvents += eventsCount;
        monthReminders += remindersCount;
      }

      const dotColors: string[] = [];
      for (const item of rawItems) {
        const cHex = item.isDeadline ? CALENDAR_HEX.coral : item.color;
        if (!dotColors.includes(cHex)) {
          dotColors.push(cHex);
        }
        if (dotColors.length >= 3) break;
      }

      return {
        dateKey: cell.dateKey,
        dayNumber: cell.dayNumber,
        inCurrentMonth: cell.inCurrentMonth,
        isToday: cell.isToday,
        shift,
        holiday: holiday
          ? {
              name: holiday.name,
              shortName: holiday.shortName,
              irrenunciable: holiday.irrenunciable,
              kind: holiday.kind,
            }
          : null,
        counts: {
          events: eventsCount,
          reminders: remindersCount,
          university: universityCount,
          hasDeadline,
          total: rawItems.length,
        },
        dotColors,
        items: rawItems.slice(0, 6).map(({ priorityWeight: _pw, ...rest }) => rest),
      };
    });

    const todayCell = days.find((d) => d.dateKey === todayKey);
    const todayShift = shiftByDate.get(todayKey) ?? null;
    const todayHoliday = todayCell?.holiday ?? null;
    const todayItems = todayCell?.items ?? [];

    c.header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    c.header('Pragma', 'no-cache');

    return c.json({
      ok: true,
      year,
      month: monthIndex + 1,
      monthLabel: `${MONTH_NAMES_ES[monthIndex]} ${year}`,
      todayKey,
      timezone: tz,
      summary: {
        shifts: monthShifts,
        restDays: monthRestDays,
        holidays: monthHolidays,
        events: monthEvents,
        reminders: monthReminders,
        universityEvaluations: monthUniCount,
        deadlines: monthDeadlineCount,
      },
      todayAgenda: {
        dateKey: todayKey,
        shift: todayShift,
        holiday: todayHoliday,
        items: todayItems,
      },
      days,
      appUrl: resolveAppUrl(c.env),
      generatedAt: nowMs,
    });
  });

  /**
   * ==========================================================================
   * 3. WIDGET 2 — INSERTAR NUEVA NOTA (`POST /api/widgets/notes`)
   * ==========================================================================
   */
  app.post('/api/widgets/notes', requireWidgetAuth, async (c) => {
    const user = c.get('user');
    let body: {
      title?: string;
      content?: string;
      text?: string;
      tags?: string[] | string;
      mode?: string;
      icon?: string;
      isPinned?: boolean;
      tz?: string;
    };
    try {
      body = await c.req.json();
    } catch {
      return c.json({ ok: false, error: 'INVALID_JSON_PAYLOAD' }, 400);
    }

    const rawTitle = (body.title ?? '').trim();
    const rawContent = String(body.content ?? body.text ?? '').replace(/\r\n/g, '\n').trim();
    const mode: 'note' | 'checklist' =
      body.mode === 'checklist' ? 'checklist' : 'note';
    const tz = sanitizeTimeZone(body.tz);
    const { dateKey: todayKey } = getLocalDateAndTimeParts(Date.now(), tz);

    if (!rawTitle && !rawContent) {
      return c.json(
        { ok: false, error: 'EMPTY_NOTE', message: 'Escribe un texto para guardar la nota.' },
        400
      );
    }

    let finalTitle = rawTitle;
    let bodyForBlocks = rawContent;

    if (!finalTitle) {
      const nonEmptyLines = rawContent
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      const firstLine = nonEmptyLines[0] ?? '';

      if (mode === 'checklist') {
        finalTitle = `Checklist · ${formatShortDateEs(todayKey)}`;
      } else if (
        nonEmptyLines.length > 1 &&
        firstLine.length > 0 &&
        firstLine.length <= 72 &&
        !/^[-*]\s*\[/.test(firstLine)
      ) {
        finalTitle = firstLine.replace(/^#+\s*/, '');
        bodyForBlocks = nonEmptyLines.slice(1).join('\n');
      } else if (firstLine.length > 0 && firstLine.length <= 64) {
        finalTitle = firstLine.replace(/^#+\s*/, '');
      } else {
        finalTitle = `Nota rápida · ${formatShortDateEs(todayKey)}`;
      }
    }

    const { blocks, contentMarkdown } = buildBlocksAndMarkdownForWidgetNote(
      bodyForBlocks,
      mode
    );
    const cleanTags = normalizeWidgetTags(body.tags);
    const icon =
      (body.icon ?? '').trim() ||
      (mode === 'checklist' ? 'ListCheck' : 'FileText');
    const id = crypto.randomUUID();
    const now = Date.now();

    const db = drizzle(c.env.DB);
    await db.insert(notePages).values({
      id,
      userId: user.id,
      parentId: null,
      title: finalTitle.slice(0, 140),
      icon: icon.slice(0, 40),
      contentMarkdown,
      blocksJson: JSON.stringify(blocks),
      tags: JSON.stringify(cleanTags),
      isPinned: Boolean(body.isPinned),
      sortOrder: 0,
      isDirty: false,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    const appUrl = resolveAppUrl(c.env).replace(/\/+$/, '');
    const noteUrl = `${appUrl}/notes?pageId=${encodeURIComponent(id)}`;

    logEvent('info', 'widget_note_created', {
      userId: user.id,
      noteId: id,
      mode,
      blockCount: blocks.length,
    });

    return c.json(
      {
        ok: true,
        note: {
          id,
          title: finalTitle.slice(0, 140),
          icon: icon.slice(0, 40),
          tags: cleanTags,
          createdAt: now,
        },
        url: noteUrl,
        message: `Nota guardada: ${finalTitle.slice(0, 60)}`,
      },
      201
    );
  });

  /**
   * ==========================================================================
   * 4. WIDGET 3 — HÁBITOS HOY (`GET /api/widgets/habits/today`)
   * ==========================================================================
   */
  app.get('/api/widgets/habits/today', requireWidgetAuth, async (c) => {
    const user = c.get('user');
    const tz = sanitizeTimeZone(c.req.query('tz'));
    const rawDate = c.req.query('date');
    const dateKey = isValidDateKey(rawDate)
      ? rawDate.trim()
      : getLocalDateAndTimeParts(Date.now(), tz).dateKey;

    const db = drizzle(c.env.DB);
    const [activeHabits, userLogs] = await Promise.all([
      db
        .select()
        .from(habits)
        .where(
          and(
            eq(habits.userId, user.id),
            isNull(habits.deletedAt),
            eq(habits.isArchived, false)
          )
        )
        .all(),
      db
        .select()
        .from(habitLogs)
        .where(and(eq(habitLogs.userId, user.id), isNull(habitLogs.deletedAt)))
        .all(),
    ]);

    const logsByHabitId = new Map<string, HabitLogRecord[]>();
    for (const log of userLogs) {
      const list = logsByHabitId.get(log.habitId);
      if (list) list.push(log);
      else logsByHabitId.set(log.habitId, [log]);
    }

    const scheduledToday = activeHabits.filter(
      (h) => !isHabitPausedOnDate(h, dateKey) && isHabitScheduledOnDate(h, dateKey)
    );
    const displayHabits =
      scheduledToday.length > 0
        ? scheduledToday
        : activeHabits.filter((h) => !isHabitPausedOnDate(h, dateKey));

    const timeOfDayRank: Record<string, number> = {
      morning: 0,
      afternoon: 1,
      evening: 2,
      any: 3,
    };

    const enriched = displayHabits
      .map((habit) => {
        const habitLogsList = logsByHabitId.get(habit.id) ?? [];
        const activeLog = habitLogsList.find((l) => l.dateKey === dateKey);
        const completedToday = isHabitLogCompleted(activeLog);
        const activeCount = activeLog ? activeLog.completedCount : 0;
        const targetPerDay = Math.max(1, habit.targetPerDay);
        const stats = computeHabitStreakStats(habit, habitLogsList, dateKey);
        const streak = stats.currentStreak;
        const bestStreak = Math.max(habit.bestStreak, stats.bestStreak);

        const mark = completedToday ? '✓' : '○';
        const quantPart =
          habit.habitType === 'quantitative'
            ? ` (${activeCount}/${targetPerDay})`
            : '';
        const streakPart = streak > 0 ? ` · 🔥 ${streak}d` : '';

        return {
          id: habit.id,
          title: habit.title,
          icon: habit.icon,
          habitType: habit.habitType,
          unit: habit.unit ?? null,
          targetPerDay,
          timeOfDay: habit.timeOfDay,
          activeCount,
          completedToday,
          streak,
          bestStreak,
          shortcutLabel: `${mark} ${habit.title}${quantPart}${streakPart}`,
          _createdAt: habit.createdAt,
        };
      })
      .sort((a, b) => {
        if (a.completedToday !== b.completedToday) {
          return a.completedToday ? 1 : -1;
        }
        const rankA = timeOfDayRank[a.timeOfDay] ?? 3;
        const rankB = timeOfDayRank[b.timeOfDay] ?? 3;
        if (rankA !== rankB) return rankA - rankB;
        return a._createdAt - b._createdAt;
      })
      .map(({ _createdAt: _c, ...rest }) => rest);

    const totalScheduled = enriched.length;
    const completedCount = enriched.filter((h) => h.completedToday).length;
    const percent =
      totalScheduled > 0 ? Math.round((completedCount / totalScheduled) * 100) : 0;

    c.header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    c.header('Pragma', 'no-cache');

    return c.json({
      ok: true,
      dateKey,
      timezone: tz,
      completedCount,
      totalScheduled,
      percent,
      habits: enriched,
      pendingLabels: enriched
        .filter((h) => !h.completedToday)
        .map((h) => h.shortcutLabel),
      allLabels: enriched.map((h) => h.shortcutLabel),
      appUrl: resolveAppUrl(c.env),
      generatedAt: Date.now(),
    });
  });

  /**
   * ==========================================================================
   * 5. WIDGET 3 — MARCAR HÁBITO REALIZADO (`POST /api/widgets/habits/toggle`)
   * ==========================================================================
   */
  app.post('/api/widgets/habits/toggle', requireWidgetAuth, async (c) => {
    const user = c.get('user');
    let body: {
      habitId?: string;
      habitTitle?: string;
      dateKey?: string;
      tz?: string;
      mode?: string;
      delta?: number;
    };
    try {
      body = await c.req.json();
    } catch {
      return c.json({ ok: false, error: 'INVALID_JSON_PAYLOAD' }, 400);
    }

    const tz = sanitizeTimeZone(body.tz);
    const dateKey = isValidDateKey(body.dateKey)
      ? body.dateKey.trim()
      : getLocalDateAndTimeParts(Date.now(), tz).dateKey;
    const mode: 'toggle' | 'complete' | 'increment' =
      body.mode === 'complete' || body.mode === 'increment'
        ? body.mode
        : 'toggle';

    const db = drizzle(c.env.DB);
    const activeHabits = await db
      .select()
      .from(habits)
      .where(
        and(
          eq(habits.userId, user.id),
          isNull(habits.deletedAt),
          eq(habits.isArchived, false)
        )
      )
      .all();

    const requestedId = (body.habitId ?? '').trim();
    const requestedTitle = (body.habitTitle ?? '').trim();

    let targetHabit = requestedId
      ? activeHabits.find((h) => h.id === requestedId)
      : undefined;

    if (!targetHabit && requestedTitle) {
      const normalizedQuery = normalizeHabitMatchCandidate(requestedTitle);
      targetHabit =
        activeHabits.find((h) => h.title.trim().toLowerCase() === normalizedQuery) ??
        activeHabits.find((h) =>
          h.title.trim().toLowerCase().includes(normalizedQuery)
        );
    }

    if (!targetHabit) {
      return c.json(
        {
          ok: false,
          error: 'HABIT_NOT_FOUND',
          message: 'No se encontró el hábito indicado.',
        },
        404
      );
    }

    const logId = `${targetHabit.id}_${dateKey}`;
    const existingLog = await db
      .select()
      .from(habitLogs)
      .where(and(eq(habitLogs.id, logId), eq(habitLogs.userId, user.id)))
      .get();

    const now = Math.max(
      Date.now(),
      targetHabit.updatedAt + 1,
      (existingLog?.updatedAt ?? 0) + 1
    );
    const targetPerDay = Math.max(1, targetHabit.targetPerDay);
    const currentlyCompleted = isHabitLogCompleted(existingLog);
    const currentCount =
      existingLog && !existingLog.deletedAt ? existingLog.completedCount : 0;

    let nextCount: number;
    let nextCompleted: boolean;
    let nextDeletedAt: number | null;

    if (targetHabit.habitType === 'quantitative') {
      if (mode === 'complete') {
        nextCount = targetPerDay;
        nextCompleted = true;
        nextDeletedAt = null;
      } else if (mode === 'toggle' && currentlyCompleted) {
        nextCount = 0;
        nextCompleted = false;
        nextDeletedAt = now;
      } else {
        const step =
          typeof body.delta === 'number' && Number.isFinite(body.delta)
            ? Math.round(body.delta)
            : 1;
        nextCount = Math.max(0, currentCount + step);
        nextCompleted = nextCount >= targetPerDay;
        nextDeletedAt = nextCount === 0 ? now : null;
      }
    } else {
      const willComplete = mode === 'complete' ? true : !currentlyCompleted;
      nextCount = willComplete ? targetPerDay : 0;
      nextCompleted = willComplete;
      nextDeletedAt = willComplete ? null : now;
    }

    const nextLogRecord: HabitLogRecord = {
      id: logId,
      habitId: targetHabit.id,
      userId: user.id,
      dateKey,
      completedCount: nextCount,
      isCompleted: nextCompleted,
      status: nextCompleted ? 'completed' : 'partial',
      isDirty: false,
      deletedAt: nextDeletedAt,
      updatedAt: now,
    };

    await db
      .insert(habitLogs)
      .values(nextLogRecord)
      .onConflictDoUpdate({
        target: habitLogs.id,
        set: {
          completedCount: nextLogRecord.completedCount,
          isCompleted: nextLogRecord.isCompleted,
          status: nextLogRecord.status,
          isDirty: false,
          deletedAt: nextLogRecord.deletedAt,
          updatedAt: nextLogRecord.updatedAt,
        },
      });

    // Recalcular racha exacta con el motor compartido
    const allUserLogs = await db
      .select()
      .from(habitLogs)
      .where(and(eq(habitLogs.userId, user.id), isNull(habitLogs.deletedAt)))
      .all();

    const habitLogsForTarget = allUserLogs.filter(
      (l) => l.habitId === targetHabit.id
    );
    const { currentStreak, bestStreak } = computeHabitStreakStats(
      targetHabit,
      habitLogsForTarget,
      dateKey
    );

    const habitUpdatedAt = Math.max(now + 1, targetHabit.updatedAt + 1);
    if (
      targetHabit.streak !== currentStreak ||
      targetHabit.bestStreak !== bestStreak
    ) {
      await db
        .update(habits)
        .set({
          streak: currentStreak,
          bestStreak,
          isDirty: false,
          updatedAt: habitUpdatedAt,
        })
        .where(eq(habits.id, targetHabit.id));
    }

    // Progreso diario global para mostrar en notificación de iOS
    const scheduledToday = activeHabits.filter(
      (h) => !isHabitPausedOnDate(h, dateKey) && isHabitScheduledOnDate(h, dateKey)
    );
    const progressScope = scheduledToday.length > 0 ? scheduledToday : activeHabits;
    const completedTodayIds = new Set(
      allUserLogs
        .filter((l) => l.dateKey === dateKey && isHabitLogCompleted(l))
        .map((l) => l.habitId)
    );
    const completedCount = progressScope.filter((h) =>
      completedTodayIds.has(h.id)
    ).length;
    const totalScheduled = progressScope.length;
    const percent =
      totalScheduled > 0 ? Math.round((completedCount / totalScheduled) * 100) : 0;

    const statusIcon = nextCompleted ? '✅' : nextCount > 0 ? '➕' : '↩️';
    const progressSuffix =
      targetHabit.habitType === 'quantitative' && !nextCompleted && nextCount > 0
        ? ` (${nextCount}/${targetPerDay})`
        : '';
    const streakSuffix = currentStreak > 0 ? ` · 🔥 ${currentStreak}d` : '';
    const message = `${statusIcon} ${targetHabit.title}${progressSuffix}${streakSuffix} (${completedCount}/${totalScheduled} hoy)`;

    logEvent('info', 'widget_habit_toggled', {
      userId: user.id,
      habitId: targetHabit.id,
      dateKey,
      completed: nextCompleted,
      activeCount: nextCount,
      streak: currentStreak,
    });

    return c.json({
      ok: true,
      dateKey,
      habit: {
        id: targetHabit.id,
        title: targetHabit.title,
        habitType: targetHabit.habitType,
        targetPerDay,
        activeCount: nextCount,
        completedToday: nextCompleted,
        streak: currentStreak,
        bestStreak,
      },
      progress: {
        completedCount,
        totalScheduled,
        percent,
      },
      message,
    });
  });
}
