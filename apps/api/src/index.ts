import { Context, Hono, Next } from 'hono';
import { cors } from 'hono/cors';
import {
  and,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
} from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import {
  tasks,
  habits,
  habitLogs,
  habitRewards,
  workBlocks,
  shiftTemplates,
  notePages,
  universityCourses,
  universityEvaluations,
  monthlyReports,
  payrollSettings,
  pushSubscriptions,
  type UniversityCourseColor,
  type UniversityEvaluationStatus,
  type WorkBlockShiftKind,
  type SyncPushRequest,
  type SyncBatchResponse,
} from '@organiza/shared/schema';
import { normalizeMultiDayEndDateKey } from '@organiza/shared/shiftInitials';
import {
  DEFAULT_MONTHLY_REPORT_TIMEZONE,
  computeMonthlyReportSnapshot,
  isMonthlyReportDueForDate,
  parseMonthKey,
} from '@organiza/shared/monthlyReports';
import { parsePayrollCutoffOverrides } from '@organiza/shared/payrollPeriod';
import {
  generateSessionToken,
  hashPassword,
  hashToken,
  resolveActionTokenSecret,
  resolveAppUrl,
  SESSION_TTL_MS,
  verifyPassword,
  type CloudflareBindings,
  type AuthenticatedUser,
} from './auth';
import {
  sendWebPushNotification,
  signReminderActionToken,
  signUniversityActionToken,
  verifyReminderActionToken,
  verifyUniversityActionToken,
} from './webPush';
import {
  buildUniversityPushMessage,
  evaluateUniversityReminderTrigger,
  getLocalDateAndTimeParts,
} from './universityNotifications';
import { registerWidgetRoutes } from './widgetRoutes';

interface AppVariables {
  user: AuthenticatedUser;
}

const app = new Hono<{
  Bindings: CloudflareBindings;
  Variables: AppVariables;
}>();

const VALID_WORK_BLOCK_SHIFT_KINDS: ReadonlySet<WorkBlockShiftKind> = new Set([
  'regular',
  'extra_shift',
  'double_shift',
  'swapped',
]);

function isMissingOvertimeOrPayrollSchemaError(error: unknown): boolean {
  const msg = (error instanceof Error ? error.message : String(error ?? '')).toLowerCase();
  return (
    (msg.includes('no such table') &&
      (msg.includes('monthly_reports') || msg.includes('payroll_settings'))) ||
    (msg.includes('no such column') &&
      (msg.includes('shift_kind') ||
        msg.includes('extra_minutes') ||
        msg.includes('planned_start_time') ||
        msg.includes('planned_end_time') ||
        msg.includes('planned_title') ||
        msg.includes('overtime_notes') ||
        msg.includes('period_start_date_key') ||
        msg.includes('period_end_date_key') ||
        msg.includes('extra_shifts_days_count') ||
        msg.includes('extra_minutes_total') ||
        msg.includes('estimated_overtime_pay_clp')))
  );
}

let didEnsureOvertimePayrollSchema = false;

async function ensureMonthlyReportsTable(rawDb: D1Database): Promise<void> {
  await rawDb.batch([
    rawDb.prepare(`CREATE TABLE IF NOT EXISTS payroll_settings (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      default_cutoff_day INTEGER NOT NULL DEFAULT 28,
      cutoff_overrides_json TEXT NOT NULL DEFAULT '{}',
      weekly_hours_regime INTEGER NOT NULL DEFAULT 42,
      ordinary_hourly_rate INTEGER NOT NULL DEFAULT 3072,
      overtime_multiplier_percent INTEGER NOT NULL DEFAULT 150,
      custom_overtime_hourly_rate INTEGER,
      is_dirty INTEGER NOT NULL DEFAULT 0,
      deleted_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`),
    rawDb.prepare(
      `CREATE INDEX IF NOT EXISTS idx_payroll_settings_user_updated ON payroll_settings(user_id, updated_at)`
    ),
    rawDb.prepare(
      `CREATE INDEX IF NOT EXISTS idx_payroll_settings_dirty ON payroll_settings(is_dirty)`
    ),
    rawDb.prepare(`CREATE TABLE IF NOT EXISTS monthly_reports (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      month_key TEXT NOT NULL,
      cutoff_date_key TEXT NOT NULL,
      period_start_date_key TEXT,
      period_end_date_key TEXT,
      worked_holidays_count INTEGER NOT NULL DEFAULT 0,
      extra_shifts_days_count INTEGER NOT NULL DEFAULT 0,
      extra_minutes_total INTEGER NOT NULL DEFAULT 0,
      estimated_overtime_pay_clp INTEGER NOT NULL DEFAULT 0,
      events_count INTEGER NOT NULL DEFAULT 0,
      habits_completion_percent INTEGER NOT NULL DEFAULT 0,
      habits_completed_count INTEGER NOT NULL DEFAULT 0,
      habits_scheduled_count INTEGER NOT NULL DEFAULT 0,
      evaluations_completed INTEGER NOT NULL DEFAULT 0,
      evaluations_total INTEGER NOT NULL DEFAULT 0,
      reminders_completed INTEGER NOT NULL DEFAULT 0,
      reminders_total INTEGER NOT NULL DEFAULT 0,
      summary_text TEXT NOT NULL DEFAULT '',
      details_json TEXT NOT NULL DEFAULT '{}',
      generated_at INTEGER NOT NULL,
      is_dirty INTEGER NOT NULL DEFAULT 0,
      deleted_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`),
    rawDb.prepare(
      `CREATE INDEX IF NOT EXISTS idx_monthly_reports_user_updated ON monthly_reports(user_id, updated_at)`
    ),
    rawDb.prepare(
      `CREATE INDEX IF NOT EXISTS idx_monthly_reports_user_month ON monthly_reports(user_id, month_key)`
    ),
    rawDb.prepare(
      `CREATE INDEX IF NOT EXISTS idx_monthly_reports_dirty ON monthly_reports(is_dirty)`
    ),
  ]);

  const alterStatements = [
    `ALTER TABLE work_blocks ADD COLUMN shift_kind TEXT NOT NULL DEFAULT 'regular'`,
    `ALTER TABLE work_blocks ADD COLUMN extra_minutes INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE work_blocks ADD COLUMN planned_start_time TEXT`,
    `ALTER TABLE work_blocks ADD COLUMN planned_end_time TEXT`,
    `ALTER TABLE work_blocks ADD COLUMN planned_title TEXT`,
    `ALTER TABLE work_blocks ADD COLUMN overtime_notes TEXT`,
    `ALTER TABLE monthly_reports ADD COLUMN period_start_date_key TEXT`,
    `ALTER TABLE monthly_reports ADD COLUMN period_end_date_key TEXT`,
    `ALTER TABLE monthly_reports ADD COLUMN extra_shifts_days_count INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE monthly_reports ADD COLUMN extra_minutes_total INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE monthly_reports ADD COLUMN estimated_overtime_pay_clp INTEGER NOT NULL DEFAULT 0`,
  ];

  for (const sql of alterStatements) {
    try {
      await rawDb.prepare(sql).run();
    } catch {
      // Columna ya existente (idempotente)
    }
  }
  didEnsureOvertimePayrollSchema = true;
}

async function ensureOvertimeSchemaOnce(rawDb: D1Database): Promise<void> {
  if (didEnsureOvertimePayrollSchema) return;
  await ensureMonthlyReportsTable(rawDb);
}

async function withMonthlyReportsTableRetry<T>(
  rawDb: D1Database,
  operation: () => Promise<T>
): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (!isMissingOvertimeOrPayrollSchemaError(error)) {
      throw error;
    }
    await ensureMonthlyReportsTable(rawDb);
    return operation();
  }
}

function logEvent(level: 'info' | 'warn' | 'error', event: string, details: Record<string, unknown>) {
  console.log(
    JSON.stringify({
      level,
      event,
      timestamp: new Date().toISOString(),
      ...details,
    })
  );
}

app.use(
  '/api/*',
  cors({
    origin: '*',
    allowHeaders: ['Content-Type', 'Authorization', 'X-Widget-Token'],
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    maxAge: 86400,
  })
);

function parseExpiresAtMs(value: number | string): number {
  if (typeof value === 'number') return value;
  const trimmed = String(value).trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  return Date.parse(trimmed);
}

async function getAuthenticatedUser(
  c: Context<{ Bindings: CloudflareBindings; Variables: AppVariables }>
): Promise<AuthenticatedUser | null> {
  const authHeader = c.req.header('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return null;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return null;
  }

  const tokenHash = await hashToken(token);
  const row = await c.env.DB.prepare(
    `SELECT u.id, u.email, u.name, s.expires_at
     FROM session s
     JOIN user u ON u.id = s.user_id
     WHERE s.token = ?
     LIMIT 1`
  )
    .bind(tokenHash)
    .first<{
      id: string;
      email: string;
      name: string;
      expires_at: number | string;
    }>();

  if (!row) {
    return null;
  }

  const expiresAtMs = parseExpiresAtMs(row.expires_at);
  if (!Number.isFinite(expiresAtMs) || expiresAtMs < Date.now()) {
    return null;
  }

  return {
    id: row.id,
    email: row.email,
    name: row.name,
  };
}

async function requireAuth(
  c: Context<{ Bindings: CloudflareBindings; Variables: AppVariables }>,
  next: Next
) {
  const user = await getAuthenticatedUser(c);
  if (!user) {
    return c.json({ ok: false, error: 'UNAUTHORIZED' }, 401);
  }

  c.set('user', user);
  await next();
}

app.get('/api/health', (c) => {
  return c.json({
    ok: true,
    service: 'organiza-app-api',
    runtime: 'cloudflare-workers-d1',
    auth: 'bearer-token',
    timestamp: Date.now(),
  });
});

/**
 * Endpoints de Autenticación Bearer Token con Web Crypto API (arquitectura FinanzApp)
 */
app.post('/api/auth/register', async (c) => {
  let body: { name?: string; email?: string; password?: string };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Solicitud JSON inválida.' }, 400);
  }

  const email = body.email?.trim().toLowerCase();
  const password = body.password;
  const name =
    body.name?.trim() || (email ? email.split('@')[0] : '') || 'Usuario Organiza';

  if (!email || !email.includes('@')) {
    return c.json({ ok: false, error: 'Ingresa un correo electrónico válido.' }, 400);
  }
  if (!password || password.length < 8) {
    return c.json(
      { ok: false, error: 'La contraseña debe tener al menos 8 caracteres.' },
      400
    );
  }

  try {
    const existing = await c.env.DB.prepare(
      'SELECT id FROM user WHERE LOWER(email) = ? LIMIT 1'
    )
      .bind(email)
      .first<{ id: string }>();

    if (existing) {
      return c.json(
        {
          ok: false,
          error: 'Ya existe una cuenta con este correo. Prueba Iniciar Sesión.',
        },
        409
      );
    }

    const now = Date.now();
    const userId = crypto.randomUUID();
    const accountRowId = crypto.randomUUID();
    const sessionId = crypto.randomUUID();
    const passwordHash = await hashPassword(password);
    const token = generateSessionToken();
    const tokenHash = await hashToken(token);
    const expiresAt = now + SESSION_TTL_MS;
    const userAgent = c.req.header('user-agent')?.slice(0, 300) ?? null;

    await c.env.DB.batch([
      c.env.DB.prepare(
        `INSERT INTO user (id, name, email, email_verified, image, created_at, updated_at)
         VALUES (?, ?, ?, 0, NULL, ?, ?)`
      ).bind(userId, name, email, now, now),
      c.env.DB.prepare(
        `INSERT INTO account (id, account_id, provider_id, user_id, password, created_at, updated_at)
         VALUES (?, ?, 'credential', ?, ?, ?, ?)`
      ).bind(accountRowId, userId, userId, passwordHash, now, now),
      c.env.DB.prepare(
        `INSERT INTO session (id, expires_at, token, created_at, updated_at, ip_address, user_agent, user_id)
         VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`
      ).bind(sessionId, expiresAt, tokenHash, now, now, userAgent, userId),
    ]);

    logEvent('info', 'auth_register_succeeded', { userId });

    return c.json(
      {
        token,
        user: { id: userId, email, name },
      },
      201
    );
  } catch (error) {
    logEvent('error', 'auth_register_failed', {
      message: error instanceof Error ? error.message : 'Unknown auth error',
    });
    return c.json(
      {
        ok: false,
        error: 'No se pudo crear la cuenta. Intenta nuevamente.',
      },
      500
    );
  }
});

app.post('/api/auth/login', async (c) => {
  let body: { email?: string; password?: string };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Solicitud JSON inválida.' }, 400);
  }

  const email = body.email?.trim().toLowerCase();
  const password = body.password;

  if (!email || !password) {
    return c.json({ ok: false, error: 'Correo y contraseña requeridos.' }, 400);
  }

  try {
    const accountRow = await c.env.DB.prepare(
      `SELECT u.id, u.email, u.name, a.id AS account_row_id, a.password AS password_hash
       FROM user u
       JOIN account a ON a.user_id = u.id AND a.provider_id = 'credential'
       WHERE LOWER(u.email) = ?
       LIMIT 1`
    )
      .bind(email)
      .first<{
        id: string;
        email: string;
        name: string;
        account_row_id: string;
        password_hash: string | null;
      }>();

    if (!accountRow || !accountRow.password_hash) {
      return c.json({ ok: false, error: 'Correo o contraseña incorrectos.' }, 401);
    }

    const verification = await verifyPassword(password, accountRow.password_hash);
    if (!verification.valid) {
      return c.json({ ok: false, error: 'Correo o contraseña incorrectos.' }, 401);
    }

    const now = Date.now();
    const token = generateSessionToken();
    const tokenHash = await hashToken(token);
    const sessionId = crypto.randomUUID();
    const expiresAt = now + SESSION_TTL_MS;
    const userAgent = c.req.header('user-agent')?.slice(0, 300) ?? null;

    const statements: D1PreparedStatement[] = [
      c.env.DB.prepare(
        `INSERT INTO session (id, expires_at, token, created_at, updated_at, ip_address, user_agent, user_id)
         VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`
      ).bind(sessionId, expiresAt, tokenHash, now, now, userAgent, accountRow.id),
      c.env.DB.prepare(
        'DELETE FROM session WHERE user_id = ? AND expires_at < ?'
      ).bind(accountRow.id, now),
    ];

    if (verification.needsRehash) {
      const upgradedHash = await hashPassword(password);
      statements.push(
        c.env.DB.prepare(
          'UPDATE account SET password = ?, updated_at = ? WHERE id = ?'
        ).bind(upgradedHash, now, accountRow.account_row_id)
      );
    }

    await c.env.DB.batch(statements);

    logEvent('info', 'auth_login_succeeded', {
      userId: accountRow.id,
      rehashed: verification.needsRehash,
    });

    return c.json({
      token,
      user: {
        id: accountRow.id,
        email: accountRow.email,
        name: accountRow.name,
      },
    });
  } catch (error) {
    logEvent('error', 'auth_login_failed', {
      message: error instanceof Error ? error.message : 'Unknown auth error',
    });
    return c.json(
      {
        ok: false,
        error: 'Error interno al iniciar sesión.',
      },
      500
    );
  }
});

app.get('/api/auth/me', async (c) => {
  const user = await getAuthenticatedUser(c);
  if (!user) {
    return c.json({ ok: false, error: 'Sesión expirada o inválida' }, 401);
  }

  return c.json({ user });
});

app.post('/api/auth/logout', async (c) => {
  const authHeader = c.req.header('Authorization');
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const tokenHash = await hashToken(token);
      await c.env.DB.prepare('DELETE FROM session WHERE token = ?')
        .bind(tokenHash)
        .run();
    }
  }
  return c.json({ ok: true });
});

/**
 * Middleware de sesión Bearer para rutas protegidas
 */
app.use('/api/sync/*', requireAuth);
app.use('/api/sync', requireAuth);
app.use('/api/push/*', requireAuth);
app.use('/api/media/upload', requireAuth);

/**
 * Motor de Sincronización Edge Batch (Push + Pull con resolución Last-Write-Wins)
 */
app.post('/api/sync', async (c) => {
  const user = c.get('user');
  const db = drizzle(c.env.DB);

  let body: SyncPushRequest;
  try {
    body = await c.req.json<SyncPushRequest>();
  } catch {
    return c.json({ ok: false, error: 'INVALID_JSON_PAYLOAD' }, 400);
  }

  const lastSyncedAt = Number.isFinite(body.lastSyncedAt) ? Math.max(0, body.lastSyncedAt) : 0;
  const serverTimestamp = Math.max(Date.now(), lastSyncedAt + 1);
  let maxWrittenUpdatedAt = serverTimestamp;
  const incoming = body.changes ?? {};
  let acceptedCount = 0;

  try {
    // 1. Upsert Tareas / Recordatorios (Last-Write-Wins por updatedAt)
    for (const item of incoming.tasks ?? []) {
      const existing = await db
        .select({
          userId: tasks.userId,
          updatedAt: tasks.updatedAt,
          reminderAt: tasks.reminderAt,
          notified: tasks.notified,
        })
        .from(tasks)
        .where(eq(tasks.id, item.id))
        .get();

      if (existing && existing.userId !== user.id) {
        continue;
      }

      if (!existing || (item.updatedAt ?? 0) >= existing.updatedAt) {
        const canonicalUpdatedAt = Math.max(serverTimestamp, item.updatedAt || serverTimestamp);
        maxWrittenUpdatedAt = Math.max(maxWrittenUpdatedAt, canonicalUpdatedAt);
        const nextReminderAt = item.reminderAt ?? null;
        const reminderChanged = !existing || existing.reminderAt !== nextReminderAt;
        const nextNotified =
          nextReminderAt === null
            ? false
            : reminderChanged
              ? Boolean(item.notified)
              : Boolean(item.notified || existing.notified);

        const sanitized = {
          id: item.id,
          userId: user.id,
          title: item.title,
          notes: item.notes ?? null,
          category: item.category ?? 'today',
          priority: item.priority ?? 2,
          isFlagged: Boolean(item.isFlagged),
          isCompleted: Boolean(item.isCompleted),
          completedAt: item.completedAt ?? null,
          dueDate: item.dueDate ?? null,
          reminderAt: nextReminderAt,
          notified: nextNotified,
          notificationId: item.notificationId ?? null,
          sourcePageId: item.sourcePageId ?? null,
          sourceBlockId: item.sourceBlockId ?? null,
          isDirty: false,
          deletedAt: item.deletedAt ?? null,
          createdAt: item.createdAt || canonicalUpdatedAt,
          updatedAt: canonicalUpdatedAt,
        };
        await db
          .insert(tasks)
          .values(sanitized)
          .onConflictDoUpdate({
            target: tasks.id,
            set: sanitized,
          });
        acceptedCount += 1;
      }
    }

    // 2. Upsert Hábitos
    for (const item of incoming.habits ?? []) {
      const existing = await db
        .select({ userId: habits.userId, updatedAt: habits.updatedAt })
        .from(habits)
        .where(eq(habits.id, item.id))
        .get();

      if (existing && existing.userId !== user.id) {
        continue;
      }

      if (!existing || (item.updatedAt ?? 0) >= existing.updatedAt) {
        const canonicalUpdatedAt = Math.max(serverTimestamp, item.updatedAt || serverTimestamp);
        maxWrittenUpdatedAt = Math.max(maxWrittenUpdatedAt, canonicalUpdatedAt);
        const sanitized = {
          id: item.id,
          userId: user.id,
          title: item.title,
          icon: item.icon ?? 'Sparkles',
          habitType: item.habitType ?? 'binary',
          unit: item.unit ?? null,
          frequency: item.frequency ?? 'daily',
          scheduledDays: item.scheduledDays ?? '[0,1,2,3,4,5,6]',
          targetPerDay: item.targetPerDay ?? 1,
          weeklyGoal: item.weeklyGoal ?? null,
          streak: item.streak ?? 0,
          bestStreak: item.bestStreak ?? 0,
          isPaused: Boolean(item.isPaused),
          pausedUntil: item.pausedUntil ?? null,
          timeOfDay: item.timeOfDay ?? 'any',
          reminderTime: item.reminderTime ?? null,
          isArchived: Boolean(item.isArchived),
          isDirty: false,
          deletedAt: item.deletedAt ?? null,
          createdAt: item.createdAt || canonicalUpdatedAt,
          updatedAt: canonicalUpdatedAt,
        };
        await db
          .insert(habits)
          .values(sanitized)
          .onConflictDoUpdate({
            target: habits.id,
            set: sanitized,
          });
        acceptedCount += 1;
      }
    }

    // 3. Upsert Registros de Hábitos (Habit Logs)
    for (const item of incoming.habitLogs ?? []) {
      const existing = await db
        .select({ userId: habitLogs.userId, updatedAt: habitLogs.updatedAt })
        .from(habitLogs)
        .where(eq(habitLogs.id, item.id))
        .get();

      if (existing && existing.userId !== user.id) {
        continue;
      }

      if (!existing || (item.updatedAt ?? 0) >= existing.updatedAt) {
        const canonicalUpdatedAt = Math.max(serverTimestamp, item.updatedAt || serverTimestamp);
        maxWrittenUpdatedAt = Math.max(maxWrittenUpdatedAt, canonicalUpdatedAt);
        const sanitized = {
          id: item.id,
          habitId: item.habitId,
          userId: user.id,
          dateKey: item.dateKey,
          completedCount: item.completedCount ?? 1,
          isCompleted: Boolean(item.isCompleted),
          status: item.status ?? (item.isCompleted ? 'completed' : 'partial'),
          isDirty: false,
          deletedAt: item.deletedAt ?? null,
          updatedAt: canonicalUpdatedAt,
        };
        await db
          .insert(habitLogs)
          .values(sanitized)
          .onConflictDoUpdate({
            target: habitLogs.id,
            set: sanitized,
          });
        acceptedCount += 1;
      }
    }

    // 3b. Upsert Premios de Hábitos (Habit Rewards)
    for (const item of incoming.habitRewards ?? []) {
      const existing = await db
        .select({ userId: habitRewards.userId, updatedAt: habitRewards.updatedAt })
        .from(habitRewards)
        .where(eq(habitRewards.id, item.id))
        .get();

      if (existing && existing.userId !== user.id) {
        continue;
      }

      if (!existing || (item.updatedAt ?? 0) >= existing.updatedAt) {
        const canonicalUpdatedAt = Math.max(serverTimestamp, item.updatedAt || serverTimestamp);
        maxWrittenUpdatedAt = Math.max(maxWrittenUpdatedAt, canonicalUpdatedAt);
        const sanitized = {
          id: item.id,
          userId: user.id,
          title: item.title,
          description: item.description ?? null,
          costPoints: item.costPoints ?? 250,
          icon: item.icon ?? 'Award',
          redeemedCount: item.redeemedCount ?? 0,
          lastRedeemedAt: item.lastRedeemedAt ?? null,
          isDirty: false,
          deletedAt: item.deletedAt ?? null,
          createdAt: item.createdAt || canonicalUpdatedAt,
          updatedAt: canonicalUpdatedAt,
        };
        await db
          .insert(habitRewards)
          .values(sanitized)
          .onConflictDoUpdate({
            target: habitRewards.id,
            set: sanitized,
          });
        acceptedCount += 1;
      }
    }

    // 4. Upsert Bloques de Horario / Time-Blocking (Batch optimizado para rotaciones anuales 6x4)
    const incomingWorkBlocks = incoming.workBlocks ?? [];
    if (incomingWorkBlocks.length > 0) {
      await ensureOvertimeSchemaOnce(c.env.DB);
      const existingWorkBlockMap = new Map<
        string,
        { userId: string; updatedAt: number }
      >();
      const workBlockIds = Array.from(
        new Set(incomingWorkBlocks.map((b) => b.id))
      );

      for (let i = 0; i < workBlockIds.length; i += 80) {
        const idChunk = workBlockIds.slice(i, i + 80);
        const rows = await db
          .select({
            id: workBlocks.id,
            userId: workBlocks.userId,
            updatedAt: workBlocks.updatedAt,
          })
          .from(workBlocks)
          .where(inArray(workBlocks.id, idChunk))
          .all();
        for (const row of rows) {
          existingWorkBlockMap.set(row.id, {
            userId: row.userId,
            updatedAt: row.updatedAt,
          });
        }
      }

      const pendingUpserts = [];
      for (const item of incomingWorkBlocks) {
        const existing = existingWorkBlockMap.get(item.id);
        if (existing && existing.userId !== user.id) {
          continue;
        }
        if (!existing || (item.updatedAt ?? 0) >= existing.updatedAt) {
          const canonicalUpdatedAt = Math.max(
            serverTimestamp,
            item.updatedAt || serverTimestamp
          );
          maxWrittenUpdatedAt = Math.max(maxWrittenUpdatedAt, canonicalUpdatedAt);
          const safeShiftKind: WorkBlockShiftKind = VALID_WORK_BLOCK_SHIFT_KINDS.has(
            item.shiftKind as WorkBlockShiftKind
          )
            ? (item.shiftKind as WorkBlockShiftKind)
            : 'regular';
          const sanitized = {
            id: item.id,
            userId: user.id,
            title: item.title,
            blockType: item.blockType ?? 'deep_work',
            dateKey: item.dateKey,
            endDateKey: normalizeMultiDayEndDateKey(item.dateKey, item.endDateKey),
            startTime: item.startTime,
            endTime: item.endTime,
            isAllDay: Boolean(item.isAllDay),
            alertMinutesBefore: item.alertMinutesBefore ?? null,
            notificationId: item.notificationId ?? null,
            color: item.color ?? null,
            linkedTaskId: item.linkedTaskId ?? null,
            locationOrLink: item.locationOrLink ?? null,
            isRecurring: Boolean(item.isRecurring),
            recurrenceDays: item.recurrenceDays ?? null,
            shiftKind: safeShiftKind,
            extraMinutes: Math.max(0, Math.trunc(Number(item.extraMinutes ?? 0) || 0)),
            plannedStartTime: item.plannedStartTime ?? null,
            plannedEndTime: item.plannedEndTime ?? null,
            plannedTitle: item.plannedTitle ?? null,
            overtimeNotes: item.overtimeNotes ?? null,
            isDirty: false,
            deletedAt: item.deletedAt ?? null,
            createdAt: item.createdAt || canonicalUpdatedAt,
            updatedAt: canonicalUpdatedAt,
          };
          pendingUpserts.push(
            db
              .insert(workBlocks)
              .values(sanitized)
              .onConflictDoUpdate({
                target: workBlocks.id,
                set: sanitized,
              })
          );
          existingWorkBlockMap.set(item.id, {
            userId: user.id,
            updatedAt: canonicalUpdatedAt,
          });
          acceptedCount += 1;
        }
      }

      for (let i = 0; i < pendingUpserts.length; i += 50) {
        const batchChunk = pendingUpserts.slice(i, i + 50);
        if (batchChunk.length > 0) {
          const first = batchChunk[0]!;
          const rest = batchChunk.slice(1);
          await db.batch([first, ...rest]);
        }
      }
    }

    // 4b. Upsert Plantillas de Turnos de Trabajo (1-Tap Shift Painter)
    for (const item of incoming.shiftTemplates ?? []) {
      const existing = await db
        .select({ userId: shiftTemplates.userId, updatedAt: shiftTemplates.updatedAt })
        .from(shiftTemplates)
        .where(eq(shiftTemplates.id, item.id))
        .get();

      if (existing && existing.userId !== user.id) {
        continue;
      }

      if (!existing || (item.updatedAt ?? 0) >= existing.updatedAt) {
        const canonicalUpdatedAt = Math.max(serverTimestamp, item.updatedAt || serverTimestamp);
        maxWrittenUpdatedAt = Math.max(maxWrittenUpdatedAt, canonicalUpdatedAt);
        const sanitized = {
          id: item.id,
          userId: user.id,
          name: item.name,
          startTime: item.startTime,
          endTime: item.endTime,
          color: item.color ?? '#7C3AED',
          alertMinutesBefore: item.alertMinutesBefore ?? null,
          locationOrLink: item.locationOrLink ?? null,
          sortOrder: item.sortOrder ?? 0,
          isDirty: false,
          deletedAt: item.deletedAt ?? null,
          createdAt: item.createdAt || canonicalUpdatedAt,
          updatedAt: canonicalUpdatedAt,
        };
        await db
          .insert(shiftTemplates)
          .values(sanitized)
          .onConflictDoUpdate({
            target: shiftTemplates.id,
            set: sanitized,
          });
        acceptedCount += 1;
      }
    }

    // 5. Upsert Páginas de Notas / Markdown (Fase 2)
    for (const item of incoming.notePages ?? []) {
      const existing = await db
        .select({ userId: notePages.userId, updatedAt: notePages.updatedAt })
        .from(notePages)
        .where(eq(notePages.id, item.id))
        .get();

      if (existing && existing.userId !== user.id) {
        continue;
      }

      if (!existing || (item.updatedAt ?? 0) >= existing.updatedAt) {
        const canonicalUpdatedAt = Math.max(serverTimestamp, item.updatedAt || serverTimestamp);
        maxWrittenUpdatedAt = Math.max(maxWrittenUpdatedAt, canonicalUpdatedAt);
        const sanitized = {
          id: item.id,
          userId: user.id,
          parentId: item.parentId ?? null,
          title: item.title,
          icon: item.icon ?? 'FileText',
          contentMarkdown: item.contentMarkdown ?? '',
          blocksJson: item.blocksJson ?? null,
          tags: item.tags ?? '[]',
          isPinned: Boolean(item.isPinned),
          sortOrder: item.sortOrder ?? 0,
          isDirty: false,
          deletedAt: item.deletedAt ?? null,
          createdAt: item.createdAt || canonicalUpdatedAt,
          updatedAt: canonicalUpdatedAt,
        };
        await db
          .insert(notePages)
          .values(sanitized)
          .onConflictDoUpdate({
            target: notePages.id,
            set: sanitized,
          });
        acceptedCount += 1;
      }
    }

    // 5b. Upsert Ramos de Universidad (Bloque Notion en Recordatorios)
    const VALID_COURSE_COLORS: ReadonlySet<UniversityCourseColor> = new Set([
      'rose',
      'amber',
      'sand',
      'peach',
      'blue',
      'emerald',
      'purple',
    ]);
    for (const item of incoming.universityCourses ?? []) {
      const existing = await db
        .select({
          userId: universityCourses.userId,
          updatedAt: universityCourses.updatedAt,
        })
        .from(universityCourses)
        .where(eq(universityCourses.id, item.id))
        .get();

      if (existing && existing.userId !== user.id) {
        continue;
      }

      if (!existing || (item.updatedAt ?? 0) >= existing.updatedAt) {
        const canonicalUpdatedAt = Math.max(
          serverTimestamp,
          item.updatedAt || serverTimestamp
        );
        maxWrittenUpdatedAt = Math.max(maxWrittenUpdatedAt, canonicalUpdatedAt);
        const safeColor: UniversityCourseColor = VALID_COURSE_COLORS.has(
          item.color
        )
          ? item.color
          : 'sand';

        const sanitized = {
          id: item.id,
          userId: user.id,
          name: item.name,
          color: safeColor,
          sortOrder: item.sortOrder ?? 0,
          isArchived: Boolean(item.isArchived),
          isDirty: false,
          deletedAt: item.deletedAt ?? null,
          createdAt: item.createdAt || canonicalUpdatedAt,
          updatedAt: canonicalUpdatedAt,
        };
        await db
          .insert(universityCourses)
          .values(sanitized)
          .onConflictDoUpdate({
            target: universityCourses.id,
            set: sanitized,
          });
        acceptedCount += 1;
      }
    }

    // 5c. Upsert Evaluaciones de Universidad (Recordatorios diarios 09:00 AM en rango de fechas)
    const VALID_EVAL_STATUSES: ReadonlySet<UniversityEvaluationStatus> = new Set([
      'pending',
      'in_progress',
      'completed',
    ]);
    const pickLatestDateKey = (
      a?: string | null,
      b?: string | null
    ): string | null => {
      if (!a) return b ?? null;
      if (!b) return a;
      return a >= b ? a : b;
    };

    for (const item of incoming.universityEvaluations ?? []) {
      const existing = await db
        .select({
          userId: universityEvaluations.userId,
          updatedAt: universityEvaluations.updatedAt,
          startDate: universityEvaluations.startDate,
          endDate: universityEvaluations.endDate,
          reminderTime: universityEvaluations.reminderTime,
          lastNotifiedDate: universityEvaluations.lastNotifiedDate,
          lastEveningNotifiedDate: universityEvaluations.lastEveningNotifiedDate,
        })
        .from(universityEvaluations)
        .where(eq(universityEvaluations.id, item.id))
        .get();

      if (existing && existing.userId !== user.id) {
        continue;
      }

      if (!existing || (item.updatedAt ?? 0) >= existing.updatedAt) {
        const canonicalUpdatedAt = Math.max(
          serverTimestamp,
          item.updatedAt || serverTimestamp
        );
        maxWrittenUpdatedAt = Math.max(maxWrittenUpdatedAt, canonicalUpdatedAt);

        const safeStatus: UniversityEvaluationStatus = VALID_EVAL_STATUSES.has(
          item.status
        )
          ? item.status
          : 'pending';
        const safeStartDate = item.startDate;
        const safeEndDate =
          item.endDate && item.endDate >= item.startDate
            ? item.endDate
            : item.startDate;
        const safeReminderTime =
          item.reminderTime && /^([01]\d|2[0-3]):[0-5]\d$/.test(item.reminderTime)
            ? item.reminderTime
            : '09:00';
        const scheduleChanged =
          !existing ||
          existing.startDate !== safeStartDate ||
          existing.endDate !== safeEndDate ||
          existing.reminderTime !== safeReminderTime;

        const nextLastNotifiedDate = scheduleChanged
          ? (item.lastNotifiedDate ?? null)
          : pickLatestDateKey(item.lastNotifiedDate, existing.lastNotifiedDate);
        const nextLastEveningNotifiedDate = scheduleChanged
          ? (item.lastEveningNotifiedDate ?? null)
          : pickLatestDateKey(
              item.lastEveningNotifiedDate,
              existing.lastEveningNotifiedDate
            );

        const sanitized = {
          id: item.id,
          userId: user.id,
          courseId: item.courseId,
          title: item.title,
          status: safeStatus,
          startDate: safeStartDate,
          endDate: safeEndDate,
          reminderEnabled:
            item.reminderEnabled !== undefined ? Boolean(item.reminderEnabled) : true,
          reminderTime: safeReminderTime,
          notifyLastDayEvening:
            item.notifyLastDayEvening !== undefined
              ? Boolean(item.notifyLastDayEvening)
              : true,
          timezone: item.timezone?.trim() || 'America/Santiago',
          lastNotifiedDate: nextLastNotifiedDate,
          lastEveningNotifiedDate: nextLastEveningNotifiedDate,
          notes: item.notes ?? null,
          completedAt:
            safeStatus === 'completed'
              ? (item.completedAt ?? canonicalUpdatedAt)
              : null,
          sortOrder: item.sortOrder ?? 0,
          isDirty: false,
          deletedAt: item.deletedAt ?? null,
          createdAt: item.createdAt || canonicalUpdatedAt,
          updatedAt: canonicalUpdatedAt,
        };
        await db
          .insert(universityEvaluations)
          .values(sanitized)
          .onConflictDoUpdate({
            target: universityEvaluations.id,
            set: sanitized,
          });
        acceptedCount += 1;
      }
    }

    // 5d. Upsert Reportes Mensuales (Corte día 30 / 28 en febrero)
    for (const item of incoming.monthlyReports ?? []) {
      if (!parseMonthKey(item.monthKey)) {
        continue;
      }

      const existing = await withMonthlyReportsTableRetry(c.env.DB, () =>
        db
          .select({
            userId: monthlyReports.userId,
            updatedAt: monthlyReports.updatedAt,
          })
          .from(monthlyReports)
          .where(eq(monthlyReports.id, item.id))
          .get()
      );

      if (existing && existing.userId !== user.id) {
        continue;
      }

      if (!existing || (item.updatedAt ?? 0) >= existing.updatedAt) {
        const canonicalUpdatedAt = Math.max(
          serverTimestamp,
          item.updatedAt || serverTimestamp
        );
        maxWrittenUpdatedAt = Math.max(maxWrittenUpdatedAt, canonicalUpdatedAt);
        const sanitized = {
          id: item.id,
          userId: user.id,
          monthKey: item.monthKey,
          cutoffDateKey: item.cutoffDateKey,
          periodStartDateKey: item.periodStartDateKey ?? null,
          periodEndDateKey: item.periodEndDateKey ?? null,
          workedHolidaysCount: Math.max(0, Math.trunc(item.workedHolidaysCount ?? 0)),
          extraShiftsDaysCount: Math.max(0, Math.trunc(item.extraShiftsDaysCount ?? 0)),
          extraMinutesTotal: Math.max(0, Math.trunc(item.extraMinutesTotal ?? 0)),
          estimatedOvertimePayClp: Math.max(
            0,
            Math.trunc(item.estimatedOvertimePayClp ?? 0)
          ),
          eventsCount: Math.max(0, Math.trunc(item.eventsCount ?? 0)),
          habitsCompletionPercent: Math.max(
            0,
            Math.min(100, Math.trunc(item.habitsCompletionPercent ?? 0))
          ),
          habitsCompletedCount: Math.max(0, Math.trunc(item.habitsCompletedCount ?? 0)),
          habitsScheduledCount: Math.max(0, Math.trunc(item.habitsScheduledCount ?? 0)),
          evaluationsCompleted: Math.max(0, Math.trunc(item.evaluationsCompleted ?? 0)),
          evaluationsTotal: Math.max(0, Math.trunc(item.evaluationsTotal ?? 0)),
          remindersCompleted: Math.max(0, Math.trunc(item.remindersCompleted ?? 0)),
          remindersTotal: Math.max(0, Math.trunc(item.remindersTotal ?? 0)),
          summaryText: item.summaryText ?? '',
          detailsJson: item.detailsJson ?? '{}',
          generatedAt: item.generatedAt || canonicalUpdatedAt,
          isDirty: false,
          deletedAt: item.deletedAt ?? null,
          createdAt: item.createdAt || canonicalUpdatedAt,
          updatedAt: canonicalUpdatedAt,
        };
        await withMonthlyReportsTableRetry(c.env.DB, () =>
          db
            .insert(monthlyReports)
            .values(sanitized)
            .onConflictDoUpdate({
              target: monthlyReports.id,
              set: sanitized,
            })
        );
        acceptedCount += 1;
      }
    }

    // 5e. Upsert Configuración de Nómina y Tarifas (Corte modificable + CLP)
    for (const item of incoming.payrollSettings ?? []) {
      const targetId = user.id;
      const existing = await withMonthlyReportsTableRetry(c.env.DB, () =>
        db
          .select({
            userId: payrollSettings.userId,
            updatedAt: payrollSettings.updatedAt,
          })
          .from(payrollSettings)
          .where(eq(payrollSettings.id, targetId))
          .get()
      );

      if (existing && existing.userId !== user.id) {
        continue;
      }

      if (!existing || (item.updatedAt ?? 0) >= existing.updatedAt) {
        const canonicalUpdatedAt = Math.max(
          serverTimestamp,
          item.updatedAt || serverTimestamp
        );
        maxWrittenUpdatedAt = Math.max(maxWrittenUpdatedAt, canonicalUpdatedAt);

        const safeCutoff = Math.max(
          1,
          Math.min(31, Math.trunc(Number(item.defaultCutoffDay) || 28))
        );
        const safeWeekly = Math.max(
          1,
          Math.min(60, Math.trunc(Number(item.weeklyHoursRegime) || 42))
        );
        const safeOrdinary = Math.max(
          0,
          Math.round(Number(item.ordinaryHourlyRate ?? 3072) || 0)
        );
        const safeMult = Math.max(
          100,
          Math.min(400, Math.round(Number(item.overtimeMultiplierPercent) || 150))
        );
        const rawCustom =
          item.customOvertimeHourlyRate !== null &&
          item.customOvertimeHourlyRate !== undefined
            ? Math.round(Number(item.customOvertimeHourlyRate))
            : null;
        const safeCustom =
          rawCustom !== null && Number.isFinite(rawCustom) && rawCustom > 0
            ? rawCustom
            : null;
        const safeOverridesJson = JSON.stringify(
          parsePayrollCutoffOverrides(item.cutoffOverridesJson)
        );

        const sanitized = {
          id: targetId,
          userId: user.id,
          defaultCutoffDay: safeCutoff,
          cutoffOverridesJson: safeOverridesJson,
          weeklyHoursRegime: safeWeekly,
          ordinaryHourlyRate: safeOrdinary,
          overtimeMultiplierPercent: safeMult,
          customOvertimeHourlyRate: safeCustom,
          isDirty: false,
          deletedAt: item.deletedAt ?? null,
          createdAt: item.createdAt || canonicalUpdatedAt,
          updatedAt: canonicalUpdatedAt,
        };
        await withMonthlyReportsTableRetry(c.env.DB, () =>
          db
            .insert(payrollSettings)
            .values(sanitized)
            .onConflictDoUpdate({
              target: payrollSettings.id,
              set: sanitized,
            })
        );
        acceptedCount += 1;
      }
    }

    // 6. Pull: Obtener todos los cambios modificados desde `lastSyncedAt` (o todo si lastSyncedAt === 0)
    await ensureOvertimeSchemaOnce(c.env.DB);
    const [
      deltaTasks,
      deltaHabits,
      deltaHabitLogs,
      deltaHabitRewards,
      deltaWorkBlocks,
      deltaShiftTemplates,
      deltaNotePages,
      deltaUniversityCourses,
      deltaUniversityEvaluations,
      deltaMonthlyReports,
      deltaPayrollSettings,
    ] = await Promise.all([
      db
        .select()
        .from(tasks)
        .where(
          lastSyncedAt === 0
            ? eq(tasks.userId, user.id)
            : and(eq(tasks.userId, user.id), gt(tasks.updatedAt, lastSyncedAt))
        )
        .all(),
      db
        .select()
        .from(habits)
        .where(
          lastSyncedAt === 0
            ? eq(habits.userId, user.id)
            : and(eq(habits.userId, user.id), gt(habits.updatedAt, lastSyncedAt))
        )
        .all(),
      db
        .select()
        .from(habitLogs)
        .where(
          lastSyncedAt === 0
            ? eq(habitLogs.userId, user.id)
            : and(eq(habitLogs.userId, user.id), gt(habitLogs.updatedAt, lastSyncedAt))
        )
        .all(),
      db
        .select()
        .from(habitRewards)
        .where(
          lastSyncedAt === 0
            ? eq(habitRewards.userId, user.id)
            : and(eq(habitRewards.userId, user.id), gt(habitRewards.updatedAt, lastSyncedAt))
        )
        .all(),
      db
        .select()
        .from(workBlocks)
        .where(
          lastSyncedAt === 0
            ? eq(workBlocks.userId, user.id)
            : and(eq(workBlocks.userId, user.id), gt(workBlocks.updatedAt, lastSyncedAt))
        )
        .all(),
      db
        .select()
        .from(shiftTemplates)
        .where(
          lastSyncedAt === 0
            ? eq(shiftTemplates.userId, user.id)
            : and(eq(shiftTemplates.userId, user.id), gt(shiftTemplates.updatedAt, lastSyncedAt))
        )
        .all(),
      db
        .select()
        .from(notePages)
        .where(
          lastSyncedAt === 0
            ? eq(notePages.userId, user.id)
            : and(eq(notePages.userId, user.id), gt(notePages.updatedAt, lastSyncedAt))
        )
        .all(),
      db
        .select()
        .from(universityCourses)
        .where(
          lastSyncedAt === 0
            ? eq(universityCourses.userId, user.id)
            : and(
                eq(universityCourses.userId, user.id),
                gt(universityCourses.updatedAt, lastSyncedAt)
              )
        )
        .all(),
      db
        .select()
        .from(universityEvaluations)
        .where(
          lastSyncedAt === 0
            ? eq(universityEvaluations.userId, user.id)
            : and(
                eq(universityEvaluations.userId, user.id),
                gt(universityEvaluations.updatedAt, lastSyncedAt)
              )
        )
        .all(),
      withMonthlyReportsTableRetry(c.env.DB, () =>
        db
          .select()
          .from(monthlyReports)
          .where(
            lastSyncedAt === 0
              ? eq(monthlyReports.userId, user.id)
              : and(
                  eq(monthlyReports.userId, user.id),
                  gt(monthlyReports.updatedAt, lastSyncedAt)
                )
          )
          .all()
      ),
      withMonthlyReportsTableRetry(c.env.DB, () =>
        db
          .select()
          .from(payrollSettings)
          .where(
            lastSyncedAt === 0
              ? eq(payrollSettings.userId, user.id)
              : and(
                  eq(payrollSettings.userId, user.id),
                  gt(payrollSettings.updatedAt, lastSyncedAt)
                )
          )
          .all()
      ),
    ]);

    let responseTimestamp = Math.max(serverTimestamp, maxWrittenUpdatedAt);
    for (const row of [
      ...deltaTasks,
      ...deltaHabits,
      ...deltaHabitLogs,
      ...deltaHabitRewards,
      ...deltaWorkBlocks,
      ...deltaShiftTemplates,
      ...deltaNotePages,
      ...deltaUniversityCourses,
      ...deltaUniversityEvaluations,
      ...deltaMonthlyReports,
      ...deltaPayrollSettings,
    ]) {
      if (row.updatedAt > responseTimestamp) {
        responseTimestamp = row.updatedAt;
      }
    }

    logEvent('info', 'sync_batch_completed', {
      userId: user.id,
      acceptedCount,
      lastSyncedAt,
      responseTimestamp,
      pulledCount:
        deltaTasks.length +
        deltaHabits.length +
        deltaHabitLogs.length +
        deltaHabitRewards.length +
        deltaWorkBlocks.length +
        deltaShiftTemplates.length +
        deltaNotePages.length +
        deltaUniversityCourses.length +
        deltaUniversityEvaluations.length +
        deltaMonthlyReports.length +
        deltaPayrollSettings.length,
    });

    const response: SyncBatchResponse = {
      ok: true,
      serverTimestamp: responseTimestamp,
      acceptedCount,
      changes: {
        tasks: deltaTasks,
        habits: deltaHabits,
        habitLogs: deltaHabitLogs,
        habitRewards: deltaHabitRewards,
        workBlocks: deltaWorkBlocks,
        shiftTemplates: deltaShiftTemplates,
        notePages: deltaNotePages,
        universityCourses: deltaUniversityCourses,
        universityEvaluations: deltaUniversityEvaluations,
        monthlyReports: deltaMonthlyReports,
        payrollSettings: deltaPayrollSettings,
      },
    };

    return c.json(response);
  } catch (error) {
    logEvent('error', 'sync_batch_failed', {
      userId: user.id,
      message: error instanceof Error ? error.message : 'Unknown error',
    });
    return c.json({ ok: false, error: 'SYNC_INTERNAL_ERROR' }, 500);
  }
});

/**
 * Endpoint ligero solo-Pull (GET /api/sync/pull?since=...)
 */
app.get('/api/sync/pull', async (c) => {
  const user = c.get('user');
  const db = drizzle(c.env.DB);
  const sinceParam = Number(c.req.query('since') ?? '0');
  const since = Number.isFinite(sinceParam) ? Math.max(0, sinceParam) : 0;

  await ensureOvertimeSchemaOnce(c.env.DB);
  const [
    deltaTasks,
    deltaHabits,
    deltaHabitLogs,
    deltaHabitRewards,
    deltaWorkBlocks,
    deltaShiftTemplates,
    deltaNotePages,
    deltaUniversityCourses,
    deltaUniversityEvaluations,
    deltaMonthlyReports,
    deltaPayrollSettings,
  ] = await Promise.all([
    db
      .select()
      .from(tasks)
      .where(
        since === 0
          ? eq(tasks.userId, user.id)
          : and(eq(tasks.userId, user.id), gt(tasks.updatedAt, since))
      )
      .all(),
    db
      .select()
      .from(habits)
      .where(
        since === 0
          ? eq(habits.userId, user.id)
          : and(eq(habits.userId, user.id), gt(habits.updatedAt, since))
      )
      .all(),
    db
      .select()
      .from(habitLogs)
      .where(
        since === 0
          ? eq(habitLogs.userId, user.id)
          : and(eq(habitLogs.userId, user.id), gt(habitLogs.updatedAt, since))
      )
      .all(),
    db
      .select()
      .from(habitRewards)
      .where(
        since === 0
          ? eq(habitRewards.userId, user.id)
          : and(eq(habitRewards.userId, user.id), gt(habitRewards.updatedAt, since))
      )
      .all(),
    db
      .select()
      .from(workBlocks)
      .where(
        since === 0
          ? eq(workBlocks.userId, user.id)
          : and(eq(workBlocks.userId, user.id), gt(workBlocks.updatedAt, since))
      )
      .all(),
    db
      .select()
      .from(shiftTemplates)
      .where(
        since === 0
          ? eq(shiftTemplates.userId, user.id)
          : and(eq(shiftTemplates.userId, user.id), gt(shiftTemplates.updatedAt, since))
      )
      .all(),
    db
      .select()
      .from(notePages)
      .where(
        since === 0
          ? eq(notePages.userId, user.id)
          : and(eq(notePages.userId, user.id), gt(notePages.updatedAt, since))
      )
      .all(),
    db
      .select()
      .from(universityCourses)
      .where(
        since === 0
          ? eq(universityCourses.userId, user.id)
          : and(
              eq(universityCourses.userId, user.id),
              gt(universityCourses.updatedAt, since)
            )
      )
      .all(),
    db
      .select()
      .from(universityEvaluations)
      .where(
        since === 0
          ? eq(universityEvaluations.userId, user.id)
          : and(
              eq(universityEvaluations.userId, user.id),
              gt(universityEvaluations.updatedAt, since)
            )
      )
      .all(),
    withMonthlyReportsTableRetry(c.env.DB, () =>
      db
        .select()
        .from(monthlyReports)
        .where(
          since === 0
            ? eq(monthlyReports.userId, user.id)
            : and(
                eq(monthlyReports.userId, user.id),
                gt(monthlyReports.updatedAt, since)
              )
        )
        .all()
    ),
    withMonthlyReportsTableRetry(c.env.DB, () =>
      db
        .select()
        .from(payrollSettings)
        .where(
          since === 0
            ? eq(payrollSettings.userId, user.id)
            : and(
                eq(payrollSettings.userId, user.id),
                gt(payrollSettings.updatedAt, since)
              )
        )
        .all()
    ),
  ]);

  let serverTimestamp = Date.now();
  for (const row of [
    ...deltaTasks,
    ...deltaHabits,
    ...deltaHabitLogs,
    ...deltaHabitRewards,
    ...deltaWorkBlocks,
    ...deltaShiftTemplates,
    ...deltaNotePages,
    ...deltaUniversityCourses,
    ...deltaUniversityEvaluations,
    ...deltaMonthlyReports,
    ...deltaPayrollSettings,
  ]) {
    if (row.updatedAt > serverTimestamp) {
      serverTimestamp = row.updatedAt;
    }
  }

  const response: SyncBatchResponse = {
    ok: true,
    serverTimestamp,
    acceptedCount: 0,
    changes: {
      tasks: deltaTasks,
      habits: deltaHabits,
      habitLogs: deltaHabitLogs,
      habitRewards: deltaHabitRewards,
      workBlocks: deltaWorkBlocks,
      shiftTemplates: deltaShiftTemplates,
      notePages: deltaNotePages,
      universityCourses: deltaUniversityCourses,
      universityEvaluations: deltaUniversityEvaluations,
      monthlyReports: deltaMonthlyReports,
      payrollSettings: deltaPayrollSettings,
    },
  };

  return c.json(response);
});

const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
};

const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB máximo (objetivo cliente ~80 KB WebP)

function decodeBase64ToUint8Array(base64Input: string): Uint8Array {
  const clean = base64Input.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Sube imágenes comprimidas (WebP ~80 KB) al bucket gratuito de Cloudflare R2.
 */
app.post('/api/media/upload', async (c) => {
  const user = c.get('user');

  const bucket = c.env.MEDIA_BUCKET;
  if (!bucket) {
    return c.json(
      { ok: false, error: 'MEDIA_BUCKET_NOT_CONFIGURED' },
      503
    );
  }

  let bytes: Uint8Array;
  let contentType = 'image/webp';

  const requestContentType = c.req.header('content-type') || '';

  try {
    if (requestContentType.includes('multipart/form-data')) {
      const formData = await c.req.formData();
      const uploaded = formData.get('file');
      if (!(uploaded instanceof File)) {
        return c.json({ ok: false, error: 'MISSING_FILE' }, 400);
      }
      contentType = (uploaded.type || 'image/webp').toLowerCase();
      bytes = new Uint8Array(await uploaded.arrayBuffer());
    } else {
      const payload = await c.req.json<{
        base64?: string;
        contentType?: string;
      }>();
      if (!payload?.base64 || typeof payload.base64 !== 'string') {
        return c.json({ ok: false, error: 'MISSING_BASE64' }, 400);
      }
      const dataUrlMatch = payload.base64.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/);
      contentType = (
        payload.contentType ||
        dataUrlMatch?.[1] ||
        'image/webp'
      ).toLowerCase();
      bytes = decodeBase64ToUint8Array(payload.base64);
    }
  } catch (error) {
    logEvent('warn', 'media_upload_parse_failed', {
      userId: user.id,
      message: error instanceof Error ? error.message : 'Invalid upload payload',
    });
    return c.json({ ok: false, error: 'INVALID_UPLOAD_PAYLOAD' }, 400);
  }

  const ext = ALLOWED_IMAGE_TYPES[contentType];
  if (!ext) {
    return c.json({ ok: false, error: 'UNSUPPORTED_MEDIA_TYPE' }, 415);
  }
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) {
    return c.json({ ok: false, error: 'IMAGE_TOO_LARGE' }, 413);
  }

  const key = `users/${user.id}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;

  await bucket.put(key, bytes, {
    httpMetadata: {
      contentType,
      cacheControl: 'public, max-age=31536000, immutable',
    },
  });

  logEvent('info', 'media_uploaded_r2', {
    userId: user.id,
    key,
    sizeBytes: bytes.byteLength,
    contentType,
  });

  return c.json({
    ok: true,
    key,
    url: `/api/media/${key}`,
    sizeBytes: bytes.byteLength,
    contentType,
  });
});

/**
 * Sirve imágenes almacenadas en Cloudflare R2 con caché inmutable.
 */
app.get('/api/media/*', async (c) => {
  const bucket = c.env.MEDIA_BUCKET;
  if (!bucket) {
    return c.json({ ok: false, error: 'MEDIA_BUCKET_NOT_CONFIGURED' }, 503);
  }

  const rawKey = c.req.path.replace(/^\/api\/media\//, '');
  let key: string;
  try {
    key = decodeURIComponent(rawKey);
  } catch {
    return c.json({ ok: false, error: 'INVALID_MEDIA_KEY' }, 400);
  }

  if (!key || key.includes('..') || key.startsWith('/')) {
    return c.json({ ok: false, error: 'INVALID_MEDIA_KEY' }, 400);
  }

  const object = await bucket.get(key);
  if (!object) {
    return c.json({ ok: false, error: 'MEDIA_NOT_FOUND' }, 404);
  }

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('ETag', object.httpEtag);
  if (!headers.get('Cache-Control')) {
    headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  }

  return new Response(object.body, {
    status: 200,
    headers,
  });
});

/**
 * Endpoints Web Push (VAPID Zero-Cost en Cloudflare D1)
 */
app.get('/api/push/vapid-public-key', async (c) => {
  const user = c.get('user');
  const db = drizzle(c.env.DB);
  const rows = await db
    .select({ id: pushSubscriptions.id })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, user.id))
    .all();

  return c.json({
    ok: true,
    configured: Boolean(c.env.VAPID_PUBLIC_KEY),
    publicKey: c.env.VAPID_PUBLIC_KEY ?? null,
    subscriptionCount: rows.length,
  });
});

app.post('/api/push/subscribe', async (c) => {
  const user = c.get('user');
  const db = drizzle(c.env.DB);

  let body: {
    endpoint?: string;
    keys?: { p256dh?: string; auth?: string };
    userAgent?: string;
  };

  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'INVALID_JSON_PAYLOAD' }, 400);
  }

  const endpoint = body.endpoint?.trim();
  const p256dh = body.keys?.p256dh?.trim();
  const authKey = body.keys?.auth?.trim();

  if (!endpoint || !endpoint.startsWith('https://') || !p256dh || !authKey) {
    return c.json({ ok: false, error: 'INVALID_PUSH_SUBSCRIPTION' }, 400);
  }

  const now = Date.now();
  const existing = await db
    .select({ id: pushSubscriptions.id, createdAt: pushSubscriptions.createdAt })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.endpoint, endpoint))
    .get();

  const recordId = existing?.id ?? crypto.randomUUID();
  const userAgent =
    body.userAgent?.trim().slice(0, 300) ||
    c.req.header('user-agent')?.slice(0, 300) ||
    null;

  await db
    .insert(pushSubscriptions)
    .values({
      id: recordId,
      userId: user.id,
      endpoint,
      p256dh,
      auth: authKey,
      userAgent,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: {
        userId: user.id,
        p256dh,
        auth: authKey,
        userAgent,
        updatedAt: now,
      },
    });

  logEvent('info', 'push_subscription_saved', {
    userId: user.id,
    subscriptionId: recordId,
  });

  return c.json({ ok: true, id: recordId, subscribed: true });
});

app.delete('/api/push/subscribe', async (c) => {
  const user = c.get('user');
  const db = drizzle(c.env.DB);

  let endpoint: string | undefined;
  try {
    const body = await c.req.json<{ endpoint?: string }>();
    endpoint = body?.endpoint?.trim();
  } catch {
    endpoint = undefined;
  }

  if (endpoint) {
    await db
      .delete(pushSubscriptions)
      .where(
        and(
          eq(pushSubscriptions.userId, user.id),
          eq(pushSubscriptions.endpoint, endpoint)
        )
      );
  } else {
    await db
      .delete(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, user.id));
  }

  return c.json({ ok: true });
});

app.post('/api/push/test', async (c) => {
  const user = c.get('user');
  if (!c.env.VAPID_PUBLIC_KEY || !c.env.VAPID_PRIVATE_KEY) {
    return c.json({ ok: false, error: 'VAPID_NOT_CONFIGURED' }, 503);
  }

  const db = drizzle(c.env.DB);
  const subs = await db
    .select()
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, user.id))
    .all();

  if (subs.length === 0) {
    return c.json({ ok: false, error: 'NO_PUSH_SUBSCRIPTIONS' }, 400);
  }

  const subject = resolveAppUrl(c.env);
  const payload = JSON.stringify({
    title: 'Organiza • Push activo',
    body: 'Las alertas en tiempo real están configuradas correctamente.',
    tag: 'organiza-push-test',
    url: '/reminders',
  });

  let sent = 0;
  let failed = 0;
  let removed = 0;
  const errors: string[] = [];

  for (const sub of subs) {
    const result = await sendWebPushNotification({
      subscription: {
        endpoint: sub.endpoint,
        p256dh: sub.p256dh,
        auth: sub.auth,
      },
      payload,
      vapidPublicKey: c.env.VAPID_PUBLIC_KEY,
      vapidPrivateKey: c.env.VAPID_PRIVATE_KEY,
      vapidSubject: subject,
    });

    if (result.ok) {
      sent += 1;
    } else {
      failed += 1;
      const reason = `HTTP ${result.status}${result.error ? `: ${result.error}` : ''}`;
      errors.push(reason);
      logEvent('warn', 'push_test_delivery_failed', {
        userId: user.id,
        subscriptionId: sub.id,
        status: result.status,
        error: result.error,
      });
      if (result.expired) {
        await db
          .delete(pushSubscriptions)
          .where(eq(pushSubscriptions.id, sub.id));
        removed += 1;
      }
    }
  }

  return c.json({
    ok: sent > 0,
    sent,
    failed,
    removed,
    errors,
    error: sent === 0 ? errors[0] : undefined,
  });
});

/**
 * Ejecuta acciones interactivas desde notificaciones del Service Worker
 * (`✓ Completar` / `⏰ +1 hora`) incluso con la web cerrada.
 */
app.post('/api/reminders/push-action', async (c) => {
  let body: {
    taskId?: string;
    action?: string;
    actionToken?: string;
  };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'INVALID_JSON_PAYLOAD' }, 400);
  }

  const taskId = body.taskId?.trim();
  const action = body.action?.trim();
  if (!taskId || (action !== 'complete' && action !== 'snooze')) {
    return c.json({ ok: false, error: 'INVALID_PUSH_ACTION' }, 400);
  }

  let authorizedUserId: string | null = null;
  if (body.actionToken) {
    const verified = await verifyReminderActionToken(
      resolveActionTokenSecret(c.env),
      body.actionToken
    );
    if (verified && verified.taskId === taskId) {
      authorizedUserId = verified.userId;
    }
  }

  if (!authorizedUserId) {
    const authUser = await getAuthenticatedUser(c);
    if (authUser) {
      authorizedUserId = authUser.id;
    }
  }

  if (!authorizedUserId) {
    return c.json({ ok: false, error: 'UNAUTHORIZED' }, 401);
  }

  const db = drizzle(c.env.DB);
  const existing = await db
    .select()
    .from(tasks)
    .where(
      and(
        eq(tasks.id, taskId),
        eq(tasks.userId, authorizedUserId),
        isNull(tasks.deletedAt)
      )
    )
    .get();

  if (!existing) {
    return c.json({ ok: false, error: 'TASK_NOT_FOUND' }, 404);
  }

  const now = Date.now();
  const nextUpdatedAt = Math.max(now, existing.updatedAt + 1);

  if (action === 'complete') {
    await db
      .update(tasks)
      .set({
        isCompleted: true,
        completedAt: now,
        notified: true,
        isDirty: false,
        updatedAt: nextUpdatedAt,
      })
      .where(eq(tasks.id, taskId));
  } else {
    const nextReminderAt = now + 60 * 60_000;
    const nextDueDate = new Date(nextReminderAt).toISOString().slice(0, 10);
    await db
      .update(tasks)
      .set({
        reminderAt: nextReminderAt,
        dueDate: nextDueDate,
        isCompleted: false,
        completedAt: null,
        notified: false,
        isDirty: false,
        updatedAt: nextUpdatedAt,
      })
      .where(eq(tasks.id, taskId));
  }

  logEvent('info', 'reminder_push_action_applied', {
    userId: authorizedUserId,
    taskId,
    action,
    updatedAt: nextUpdatedAt,
  });

  return c.json({
    ok: true,
    taskId,
    action,
    updatedAt: nextUpdatedAt,
  });
});

/**
 * Acción directa desde la notificación Web Push de Universidad (`✓ Marcar realizada`)
 * Marca la evaluación como completada en D1 y detiene automáticamente las notificaciones diarias.
 */
app.post('/api/university/push-action', async (c) => {
  let body: {
    evaluationId?: string;
    action?: string;
    actionToken?: string;
  };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'INVALID_JSON_PAYLOAD' }, 400);
  }

  const evaluationId = body.evaluationId?.trim();
  const action = body.action?.trim();
  if (!evaluationId || action !== 'complete') {
    return c.json({ ok: false, error: 'INVALID_UNIVERSITY_PUSH_ACTION' }, 400);
  }

  let authorizedUserId: string | null = null;
  if (body.actionToken) {
    const verified = await verifyUniversityActionToken(
      resolveActionTokenSecret(c.env),
      body.actionToken
    );
    if (verified && verified.evaluationId === evaluationId) {
      authorizedUserId = verified.userId;
    }
  }

  if (!authorizedUserId) {
    const authUser = await getAuthenticatedUser(c);
    if (authUser) {
      authorizedUserId = authUser.id;
    }
  }

  if (!authorizedUserId) {
    return c.json({ ok: false, error: 'UNAUTHORIZED' }, 401);
  }

  const db = drizzle(c.env.DB);
  const existing = await db
    .select()
    .from(universityEvaluations)
    .where(
      and(
        eq(universityEvaluations.id, evaluationId),
        eq(universityEvaluations.userId, authorizedUserId),
        isNull(universityEvaluations.deletedAt)
      )
    )
    .get();

  if (!existing) {
    return c.json({ ok: false, error: 'EVALUATION_NOT_FOUND' }, 404);
  }

  const now = Date.now();
  const nextUpdatedAt = Math.max(now, existing.updatedAt + 1);

  await db
    .update(universityEvaluations)
    .set({
      status: 'completed',
      completedAt: now,
      isDirty: false,
      updatedAt: nextUpdatedAt,
    })
    .where(eq(universityEvaluations.id, evaluationId));

  logEvent('info', 'university_push_action_completed', {
    userId: authorizedUserId,
    evaluationId,
    updatedAt: nextUpdatedAt,
  });

  return c.json({
    ok: true,
    evaluationId,
    action: 'complete',
    updatedAt: nextUpdatedAt,
  });
});

registerWidgetRoutes(app, {
  requireAuth,
  getAuthenticatedUser,
  logEvent,
});

app.all('*', async (c) => {
  if (c.env.ASSETS) {
    const assetResponse = await c.env.ASSETS.fetch(c.req.raw);
    if (c.req.path === '/sw.js') {
      const headers = new Headers(assetResponse.headers);
      headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
      headers.set('Service-Worker-Allowed', '/');
      return new Response(assetResponse.body, {
        status: assetResponse.status,
        statusText: assetResponse.statusText,
        headers,
      });
    }
    if (c.req.path === '/manifest.json') {
      const headers = new Headers(assetResponse.headers);
      headers.set('Content-Type', 'application/manifest+json; charset=utf-8');
      headers.set('Cache-Control', 'public, max-age=3600');
      return new Response(assetResponse.body, {
        status: assetResponse.status,
        statusText: assetResponse.statusText,
        headers,
      });
    }
    const contentType = assetResponse.headers.get('content-type') || '';
    if (contentType.includes('text/html') || c.req.path === '/' || c.req.path === '/index.html') {
      const headers = new Headers(assetResponse.headers);
      headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
      return new Response(assetResponse.body, {
        status: assetResponse.status,
        statusText: assetResponse.statusText,
        headers,
      });
    }
    return assetResponse;
  }
  return c.notFound();
});

async function processDueRemindersCron(
  env: CloudflareBindings,
  scheduledTimeMs: number
): Promise<void> {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
    logEvent('warn', 'push_cron_missing_vapid', {
      scheduledTimeMs,
    });
    return;
  }

  const db = drizzle(env.DB);
  const now = scheduledTimeMs > 0 ? scheduledTimeMs : Date.now();

  const [dueTasks, activeUniversityEvals] = await Promise.all([
    db
      .select()
      .from(tasks)
      .where(
        and(
          isNull(tasks.deletedAt),
          eq(tasks.isCompleted, false),
          eq(tasks.notified, false),
          isNotNull(tasks.reminderAt),
          lte(tasks.reminderAt, now)
        )
      )
      .limit(30)
      .all(),
    db
      .select()
      .from(universityEvaluations)
      .where(
        and(
          isNull(universityEvaluations.deletedAt),
          ne(universityEvaluations.status, 'completed'),
          eq(universityEvaluations.reminderEnabled, true)
        )
      )
      .limit(100)
      .all(),
  ]);

  // Filtrar evaluaciones universitarias cuya ventana y hora local disparan en este tick
  const candidateUniversityTriggers = activeUniversityEvals
    .map((ev) => ({
      ev,
      decision: evaluateUniversityReminderTrigger(ev, now),
    }))
    .filter(
      (
        entry
      ): entry is {
        ev: (typeof activeUniversityEvals)[number];
        decision: NonNullable<ReturnType<typeof evaluateUniversityReminderTrigger>>;
      } => entry.decision !== null
    );

  // Verificar ramos activos (no eliminados ni archivados) para las evaluaciones disparables
  const courseMap = new Map<string, { name: string; isArchived: boolean }>();
  if (candidateUniversityTriggers.length > 0) {
    const courseIds = Array.from(
      new Set(candidateUniversityTriggers.map((entry) => entry.ev.courseId))
    );
    const courseRows = await db
      .select({
        id: universityCourses.id,
        name: universityCourses.name,
        isArchived: universityCourses.isArchived,
        deletedAt: universityCourses.deletedAt,
      })
      .from(universityCourses)
      .where(
        and(
          inArray(universityCourses.id, courseIds),
          isNull(universityCourses.deletedAt)
        )
      )
      .all();

    for (const cRow of courseRows) {
      courseMap.set(cRow.id, {
        name: cRow.name,
        isArchived: Boolean(cRow.isArchived),
      });
    }
  }

  const dueUniversityTriggers = candidateUniversityTriggers.filter((entry) => {
    const course = courseMap.get(entry.ev.courseId);
    if (!course) return false;
    return !course.isArchived;
  });

  if (dueTasks.length === 0 && dueUniversityTriggers.length === 0) {
    return;
  }

  const userIds = Array.from(
    new Set([
      ...dueTasks.map((t) => t.userId),
      ...dueUniversityTriggers.map((u) => u.ev.userId),
    ])
  );
  const allSubs = await db
    .select()
    .from(pushSubscriptions)
    .where(inArray(pushSubscriptions.userId, userIds))
    .all();

  const subsByUser = new Map<string, typeof allSubs>();
  for (const sub of allSubs) {
    const list = subsByUser.get(sub.userId);
    if (list) {
      list.push(sub);
    } else {
      subsByUser.set(sub.userId, [sub]);
    }
  }

  const subject = resolveAppUrl(env);
  const actionTokenSecret = resolveActionTokenSecret(env);
  const MAX_SUBREQUESTS = 40;
  let subrequestsUsed = 0;
  let sentCount = 0;
  let notifiedTasks = 0;
  let notifiedUniversityEvals = 0;

  // 1. Recordatorios regulares puntuales
  for (const task of dueTasks) {
    const userSubs = subsByUser.get(task.userId) ?? [];

    if (userSubs.length === 0) {
      await db
        .update(tasks)
        .set({
          notified: true,
          updatedAt: Math.max(now, task.updatedAt + 1),
        })
        .where(eq(tasks.id, task.id));
      notifiedTasks += 1;
      continue;
    }

    if (subrequestsUsed + userSubs.length > MAX_SUBREQUESTS) {
      break;
    }

    const actionToken = await signReminderActionToken(
      actionTokenSecret,
      task.id,
      task.userId
    );
    const isUrgent = Boolean(task.isFlagged) || task.priority === 3;
    const payload = JSON.stringify({
      title: isUrgent
        ? '⚡ Recordatorio urgente • Organiza'
        : 'Recordatorio • Organiza',
      body: task.title,
      tag: `reminder-${task.id}`,
      url: '/reminders',
      taskId: task.id,
      actionToken,
    });

    for (const sub of userSubs) {
      subrequestsUsed += 1;
      const res = await sendWebPushNotification({
        subscription: {
          endpoint: sub.endpoint,
          p256dh: sub.p256dh,
          auth: sub.auth,
        },
        payload,
        vapidPublicKey: env.VAPID_PUBLIC_KEY,
        vapidPrivateKey: env.VAPID_PRIVATE_KEY,
        vapidSubject: subject,
      });

      if (res.ok) {
        sentCount += 1;
      } else if (res.expired) {
        await db
          .delete(pushSubscriptions)
          .where(eq(pushSubscriptions.id, sub.id));
      } else {
        logEvent('warn', 'push_cron_delivery_failed', {
          taskId: task.id,
          subscriptionId: sub.id,
          status: res.status,
          error: res.error,
        });
      }
    }

    await db
      .update(tasks)
      .set({
        notified: true,
        updatedAt: Math.max(now, task.updatedAt + 1),
      })
      .where(eq(tasks.id, task.id));
    notifiedTasks += 1;
  }

  // 2. Recordatorios diarios de evaluaciones universitarias (09:00 AM + refuerzo último día 18:00)
  for (const { ev, decision } of dueUniversityTriggers) {
    const userSubs = subsByUser.get(ev.userId) ?? [];
    const nextUpdateFields: {
      lastNotifiedDate?: string;
      lastEveningNotifiedDate?: string;
      updatedAt: number;
    } = {
      updatedAt: Math.max(now, ev.updatedAt + 1),
    };

    if (decision.markBothDone) {
      nextUpdateFields.lastNotifiedDate = decision.localDateKey;
      nextUpdateFields.lastEveningNotifiedDate = decision.localDateKey;
    } else if (decision.kind === 'last_day_evening') {
      nextUpdateFields.lastEveningNotifiedDate = decision.localDateKey;
    } else {
      nextUpdateFields.lastNotifiedDate = decision.localDateKey;
    }

    if (userSubs.length === 0) {
      await db
        .update(universityEvaluations)
        .set(nextUpdateFields)
        .where(eq(universityEvaluations.id, ev.id));
      notifiedUniversityEvals += 1;
      continue;
    }

    if (subrequestsUsed + userSubs.length > MAX_SUBREQUESTS) {
      break;
    }

    const courseName = courseMap.get(ev.courseId)?.name ?? 'Universidad';
    const message = buildUniversityPushMessage({
      courseName,
      evaluationTitle: ev.title,
      endDate: ev.endDate,
      kind: decision.kind,
      daysRemaining: decision.daysRemaining,
    });
    const actionToken = await signUniversityActionToken(
      actionTokenSecret,
      ev.id,
      ev.userId
    );
    const payload = JSON.stringify({
      title: message.title,
      body: message.body,
      tag: `university-eval-${ev.id}-${decision.kind}`,
      url: '/reminders?tab=university',
      evaluationId: ev.id,
      actionToken,
    });

    for (const sub of userSubs) {
      subrequestsUsed += 1;
      const res = await sendWebPushNotification({
        subscription: {
          endpoint: sub.endpoint,
          p256dh: sub.p256dh,
          auth: sub.auth,
        },
        payload,
        vapidPublicKey: env.VAPID_PUBLIC_KEY,
        vapidPrivateKey: env.VAPID_PRIVATE_KEY,
        vapidSubject: subject,
      });

      if (res.ok) {
        sentCount += 1;
      } else if (res.expired) {
        await db
          .delete(pushSubscriptions)
          .where(eq(pushSubscriptions.id, sub.id));
      } else {
        logEvent('warn', 'university_push_delivery_failed', {
          evaluationId: ev.id,
          subscriptionId: sub.id,
          status: res.status,
          error: res.error,
        });
      }
    }

    await db
      .update(universityEvaluations)
      .set(nextUpdateFields)
      .where(eq(universityEvaluations.id, ev.id));
    notifiedUniversityEvals += 1;
  }

  logEvent('info', 'push_cron_completed', {
    dueCount: dueTasks.length,
    dueUniversityCount: dueUniversityTriggers.length,
    notifiedTasks,
    notifiedUniversityEvals,
    sentCount,
    subrequestsUsed,
  });
}

async function processMonthlyReportsCron(
  env: CloudflareBindings,
  scheduledTimeMs: number
): Promise<void> {
  const now = scheduledTimeMs > 0 ? scheduledTimeMs : Date.now();
  const { dateKey: localDateKey, timeHHmm } = getLocalDateAndTimeParts(
    now,
    DEFAULT_MONTHLY_REPORT_TIMEZONE
  );

  // Evaluar cada 30 min para soportar cortes personalizados por usuario (ej. día 28 o personalizado) sin saturar D1
  const minute = Number(timeHHmm.slice(3, 5));
  if (Number.isFinite(minute) && minute % 30 !== 0) {
    return;
  }

  const currentMonthKey = localDateKey.slice(0, 7);
  await ensureOvertimeSchemaOnce(env.DB);

  const pendingUsersRes = await withMonthlyReportsTableRetry(env.DB, () =>
    env.DB.prepare(
      `SELECT u.id
       FROM user u
       LEFT JOIN monthly_reports mr
         ON mr.user_id = u.id
        AND mr.month_key = ?
        AND mr.deleted_at IS NULL
       WHERE mr.id IS NULL
       LIMIT 15`
    )
      .bind(currentMonthKey)
      .all<{ id: string }>()
  );

  const pendingUsers = pendingUsersRes.results ?? [];
  if (pendingUsers.length === 0) {
    return;
  }

  const db = drizzle(env.DB);
  let generatedCount = 0;

  for (const userRow of pendingUsers) {
    const userId = userRow.id;
    const userPayroll = await db
      .select()
      .from(payrollSettings)
      .where(and(eq(payrollSettings.userId, userId), isNull(payrollSettings.deletedAt)))
      .get();

    const userDueCheck = isMonthlyReportDueForDate(localDateKey, userPayroll);
    if (!userDueCheck.due) {
      continue;
    }

    const [
      userWorkBlocks,
      userHabits,
      userHabitLogs,
      userTasks,
      userCourses,
      userEvaluations,
    ] = await Promise.all([
      db
        .select()
        .from(workBlocks)
        .where(and(eq(workBlocks.userId, userId), isNull(workBlocks.deletedAt)))
        .all(),
      db
        .select()
        .from(habits)
        .where(and(eq(habits.userId, userId), isNull(habits.deletedAt)))
        .all(),
      db
        .select()
        .from(habitLogs)
        .where(and(eq(habitLogs.userId, userId), isNull(habitLogs.deletedAt)))
        .all(),
      db
        .select()
        .from(tasks)
        .where(and(eq(tasks.userId, userId), isNull(tasks.deletedAt)))
        .all(),
      db
        .select()
        .from(universityCourses)
        .where(
          and(eq(universityCourses.userId, userId), isNull(universityCourses.deletedAt))
        )
        .all(),
      db
        .select()
        .from(universityEvaluations)
        .where(
          and(
            eq(universityEvaluations.userId, userId),
            isNull(universityEvaluations.deletedAt)
          )
        )
        .all(),
    ]);

    const computed = computeMonthlyReportSnapshot({
      userId,
      monthKey: userDueCheck.monthKey,
      asOfDateKey: localDateKey,
      timeZone: DEFAULT_MONTHLY_REPORT_TIMEZONE,
      payrollSettings: userPayroll ?? null,
      workBlocks: userWorkBlocks,
      habits: userHabits,
      habitLogs: userHabitLogs,
      tasks: userTasks,
      universityCourses: userCourses,
      universityEvaluations: userEvaluations,
    });

    const writeTimestamp = Date.now();
    const record = {
      id: computed.id,
      userId: computed.userId,
      monthKey: computed.monthKey,
      cutoffDateKey: computed.cutoffDateKey,
      periodStartDateKey: computed.periodStartDateKey,
      periodEndDateKey: computed.periodEndDateKey,
      workedHolidaysCount: computed.workedHolidaysCount,
      extraShiftsDaysCount: computed.extraShiftsDaysCount,
      extraMinutesTotal: computed.extraMinutesTotal,
      estimatedOvertimePayClp: computed.estimatedOvertimePayClp,
      eventsCount: computed.eventsCount,
      habitsCompletionPercent: computed.habitsCompletionPercent,
      habitsCompletedCount: computed.habitsCompletedCount,
      habitsScheduledCount: computed.habitsScheduledCount,
      evaluationsCompleted: computed.evaluationsCompleted,
      evaluationsTotal: computed.evaluationsTotal,
      remindersCompleted: computed.remindersCompleted,
      remindersTotal: computed.remindersTotal,
      summaryText: computed.summaryText,
      detailsJson: computed.detailsJson,
      generatedAt: writeTimestamp,
      isDirty: false,
      deletedAt: null,
      createdAt: writeTimestamp,
      updatedAt: writeTimestamp,
    };

    await db
      .insert(monthlyReports)
      .values(record)
      .onConflictDoUpdate({
        target: monthlyReports.id,
        set: record,
      });

    generatedCount += 1;
  }

  if (generatedCount > 0) {
    logEvent('info', 'monthly_reports_cron_completed', {
      monthKey: currentMonthKey,
      localDateKey,
      generatedCount,
    });
  }
}

export default {
  fetch: app.fetch,
  async scheduled(
    controller: ScheduledController,
    env: CloudflareBindings,
    ctx: ExecutionContext
  ) {
    ctx.waitUntil(
      Promise.allSettled([
        processDueRemindersCron(env, controller.scheduledTime),
        processMonthlyReportsCron(env, controller.scheduledTime),
      ]).then((results) => {
        for (const result of results) {
          if (result.status === 'rejected') {
            logEvent('error', 'scheduled_task_failed', {
              message:
                result.reason instanceof Error
                  ? result.reason.message
                  : String(result.reason ?? 'Unknown cron error'),
            });
          }
        }
      })
    );
  },
};
